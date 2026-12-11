import asyncio
import json
import os
import unittest
from io import BytesIO
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import Mock, call, patch

import httpx
import main
from fastapi.testclient import TestClient
from pypdf import PdfWriter
from pypdf.generic import DecodedStreamObject, DictionaryObject, NameObject


class GeminiChatTests(unittest.TestCase):
    def setUp(self) -> None:
        self.client = TestClient(main.app)

    def test_missing_gemini_environment_variable_is_not_configured(self) -> None:
        with patch.dict(os.environ), patch.object(main, "load_dotenv") as load_dotenv:
            os.environ.pop("GEMINI_API_KEY", None)
            api_key = main._load_gemini_api_key()

        self.assertEqual(api_key, "")
        load_dotenv.assert_called_once_with(
            Path(main.__file__).resolve().with_name(".env"),
            override=False,
        )

    def test_present_gemini_environment_variable_is_loaded(self) -> None:
        with patch.dict(os.environ, {"GEMINI_API_KEY": "mocked-gemini-key"}), patch.object(
            main,
            "load_dotenv",
        ) as load_dotenv:
            api_key = main._load_gemini_api_key()

        self.assertEqual(api_key, "mocked-gemini-key")
        load_dotenv.assert_called_once_with(
            Path(main.__file__).resolve().with_name(".env"),
            override=False,
        )

    def test_chat_uses_gemini_and_preserves_history(self) -> None:
        history = [
            {"role": "user", "content": "Earlier question"},
            {"role": "assistant", "content": "Earlier answer"},
        ]
        with patch.object(main, "GEMINI_API_KEY", "test-key"), patch.object(
            main,
            "_generate_with_gemini",
            return_value="Gemini answer.",
        ) as gemini:
            response = self.client.post(
                "/chat",
                json={"message": "Follow-up", "history": history},
            )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(
            response.json(),
            {
                "reply": "Gemini answer.",
                "provider_used": "gemini",
                "provider": "gemini",
                "model": "gemini-3.5-flash-lite",
            },
        )
        gemini.assert_called_once_with(
            history + [{"role": "user", "content": "Follow-up"}]
        )

    def test_chat_uses_gemini_for_legacy_mode_values(self) -> None:
        with patch.object(main, "GEMINI_API_KEY", "test-key"), patch.object(
            main,
            "_generate_with_gemini",
            return_value="Gemini answer.",
        ) as gemini:
            response = self.client.post(
                "/chat",
                json={"message": "Question", "mode": "DUAL_VERIFICATION"},
            )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["provider_used"], "gemini")
        gemini.assert_called_once()

    def test_chat_fails_clearly_when_key_is_missing(self) -> None:
        with patch.object(main, "GEMINI_API_KEY", ""), patch.object(
            main,
            "_generate_with_gemini",
        ) as gemini:
            response = self.client.post("/chat", json={"message": "Question"})

        self.assertEqual(response.status_code, 503)
        self.assertIn("GEMINI_API_KEY is not configured", response.json()["detail"])
        gemini.assert_not_called()

    def test_chat_returns_a_gateway_error_on_gemini_failure(self) -> None:
        with patch.object(main, "GEMINI_API_KEY", "test-key"), patch.object(
            main,
            "_generate_with_gemini",
            side_effect=main.ProviderError("timed out"),
        ) as gemini:
            response = self.client.post("/chat", json={"message": "Question"})

        self.assertEqual(response.status_code, 504)
        self.assertIn("Gemini could not generate an answer", response.json()["detail"])
        gemini.assert_called_once()

    def test_health_reports_configuration_without_calling_gemini(self) -> None:
        with patch.object(main, "GEMINI_API_KEY", ""):
            response = self.client.get("/health")

        self.assertEqual(response.status_code, 200)
        self.assertEqual(
            response.json(),
            {"status": "ok", "gemini_configured": False},
        )

    def test_gemini_sdk_receives_fixed_model_and_timeout(self) -> None:
        fake_client = Mock()
        fake_client.models.generate_content.return_value = SimpleNamespace(text="Answer")

        with patch.object(main, "GEMINI_API_KEY", "test-key"), patch.object(
            main.genai,
            "Client",
            return_value=fake_client,
        ) as create_client:
            answer = main._generate_gemini_content("Question")

        self.assertEqual(answer, "Answer")
        self.assertEqual(create_client.call_args.kwargs["api_key"], "test-key")
        options = create_client.call_args.kwargs["http_options"]
        self.assertEqual(options.timeout, int(main.GEMINI_TIMEOUT_SECONDS * 1000))
        self.assertEqual(options.retry_options.attempts, 1)
        request = fake_client.models.generate_content.call_args.kwargs
        self.assertEqual(request["model"], "gemini-3.5-flash-lite")
        self.assertEqual(request["contents"], "Question")
        fake_client.close.assert_called_once()

    def test_gemini_sdk_uses_json_mode_for_mind_map_schema(self) -> None:
        fake_client = Mock()
        fake_client.models.generate_content.return_value = SimpleNamespace(
            text='{"central_topic":"Topic","branches":[]}'
        )

        with patch.object(main, "GEMINI_API_KEY", "test-key"), patch.object(
            main.genai,
            "Client",
            return_value=fake_client,
        ):
            main._generate_gemini_content(
                "Generate a mind map.",
                response_schema=main._mind_map_response_schema(),
            )

        config = fake_client.models.generate_content.call_args.kwargs["config"]
        self.assertEqual(config.response_mime_type, "application/json")
        self.assertEqual(
            config.response_schema.required,
            ["central_topic", "branches"],
        )
        self.assertFalse(config.response_schema.additional_properties)
        branch_schema = config.response_schema.properties["branches"].items
        self.assertEqual(
            branch_schema.required,
            ["title", "details", "children"],
        )

    def test_temporary_gemini_error_retries_then_succeeds(self) -> None:
        fake_client = Mock()
        fake_client.models.generate_content.side_effect = [
            main.genai_errors.APIError(
                503,
                {"status": "UNAVAILABLE", "message": "Model temporarily unavailable."},
            ),
            main.genai_errors.APIError(
                503,
                {"status": "UNAVAILABLE", "message": "Model still unavailable."},
            ),
            SimpleNamespace(text="Recovered answer."),
        ]

        with patch.object(main, "GEMINI_API_KEY", "test-key"), patch.object(
            main.genai,
            "Client",
            return_value=fake_client,
        ), patch.object(main.time, "sleep") as sleep:
            answer = main._generate_gemini_content("Question")

        self.assertEqual(answer, "Recovered answer.")
        self.assertEqual(fake_client.models.generate_content.call_count, 3)
        self.assertEqual(
            sleep.call_args_list,
            [
                call(main.GEMINI_RETRY_BASE_DELAY_SECONDS),
                call(main.GEMINI_RETRY_BASE_DELAY_SECONDS * 2),
            ],
        )

    def test_minute_quota_error_respects_retry_after_header(self) -> None:
        quota_error = main.genai_errors.APIError(
            429,
            {
                "status": "RESOURCE_EXHAUSTED",
                "message": "Quota exceeded.",
                "details": [
                    {
                        "quotaId": "GenerateRequestsPerMinutePerProjectPerModel",
                    }
                ],
            },
            response=httpx.Response(
                429,
                headers={"Retry-After": "2.5"},
                request=httpx.Request("POST", "https://example.test"),
            ),
        )
        fake_client = Mock()
        fake_client.models.generate_content.side_effect = [
            quota_error,
            SimpleNamespace(text="Recovered answer."),
        ]

        with patch.object(main, "GEMINI_API_KEY", "test-key"), patch.object(
            main.genai,
            "Client",
            return_value=fake_client,
        ), patch.object(main.time, "sleep") as sleep:
            answer = main._generate_gemini_content("Question")

        self.assertEqual(answer, "Recovered answer.")
        self.assertEqual(fake_client.models.generate_content.call_count, 2)
        sleep.assert_called_once_with(2.5)
        self.assertEqual(main._gemini_quota_type(quota_error), "requests_per_minute")

    def test_daily_quota_error_is_not_retried(self) -> None:
        daily_quota_error = main.genai_errors.APIError(
            429,
            {
                "status": "RESOURCE_EXHAUSTED",
                "message": "Quota exceeded.",
                "details": [
                    {
                        "quotaMetric": "generativelanguage.googleapis.com/"
                        "generate_content_free_tier_requests",
                        "quotaId": "GenerateRequestsPerDayPerProjectPerModel-FreeTier",
                    }
                ],
            },
        )
        fake_client = Mock()
        fake_client.models.generate_content.side_effect = daily_quota_error

        with patch.object(main, "GEMINI_API_KEY", "test-key"), patch.object(
            main.genai,
            "Client",
            return_value=fake_client,
        ), patch.object(main.time, "sleep") as sleep:
            with self.assertRaises(main.ProviderError) as raised:
                main._generate_gemini_content("Question")

        self.assertEqual(raised.exception.reason, "quota exceeded")
        self.assertEqual(raised.exception.quota_type, "requests_per_day")
        self.assertEqual(fake_client.models.generate_content.call_count, 1)
        sleep.assert_not_called()

    def test_tokens_per_minute_quota_is_classified(self) -> None:
        quota_error = main.genai_errors.APIError(
            429,
            {
                "status": "RESOURCE_EXHAUSTED",
                "details": [
                    {
                        "quotaId": "GenerateContentInputTokensPerModelPerMinute",
                    }
                ],
            },
        )

        self.assertEqual(main._gemini_quota_type(quota_error), "tokens_per_minute")

    def test_gemini_errors_do_not_expose_api_key(self) -> None:
        api_key = "mocked-secret-key"
        fake_client = Mock()
        fake_client.models.generate_content.side_effect = main.genai_errors.APIError(
            401,
            {"status": "UNAUTHENTICATED", "message": f"Credential rejected: {api_key}"},
        )

        with patch.object(main, "GEMINI_API_KEY", api_key), patch.object(
            main.genai,
            "Client",
            return_value=fake_client,
        ):
            response = self.client.post("/chat", json={"message": "Question"})

        self.assertEqual(response.status_code, 503)
        self.assertNotIn(api_key, response.text)


class PdfChatTests(unittest.TestCase):
    def setUp(self) -> None:
        self.client = TestClient(main.app)

    @staticmethod
    def _create_pdf(text: str | None = "Text from attached PDF") -> bytes:
        writer = PdfWriter()
        page = writer.add_blank_page(width=612, height=792)
        if text:
            font = DictionaryObject(
                {
                    NameObject("/Type"): NameObject("/Font"),
                    NameObject("/Subtype"): NameObject("/Type1"),
                    NameObject("/BaseFont"): NameObject("/Helvetica"),
                }
            )
            font_reference = writer._add_object(font)
            page[NameObject("/Resources")] = DictionaryObject(
                {
                    NameObject("/Font"): DictionaryObject(
                        {NameObject("/F1"): font_reference}
                    )
                }
            )
            content = DecodedStreamObject()
            content.set_data(
                f"BT /F1 12 Tf 72 720 Td ({text}) Tj ET".encode("ascii")
            )
            page[NameObject("/Contents")] = writer._add_object(content)

        output = BytesIO()
        writer.write(output)
        return output.getvalue()

    def _post_pdf(
        self,
        content: bytes,
        filename: str = "notes.pdf",
        message: str = "Summarize this document.",
        history: list[dict[str, str]] | None = None,
    ):
        return self.client.post(
            "/chat/with-pdf",
            data={
                "message": message,
                "history": json.dumps(history or []),
            },
            files={"file": (filename, content, "application/pdf")},
        )

    def _post_documents(
        self,
        documents: list[tuple[str | None, str, bytes, str]],
        *,
        message: str = "Compare these documents.",
        history: list[dict[str, str]] | None = None,
    ):
        return self.client.post(
            "/chat/with-documents",
            data={
                "message": message,
                "history": json.dumps(history or []),
                "document_ids": json.dumps([item[0] for item in documents]),
            },
            files=[
                ("files", (filename, content, content_type))
                for _document_id, filename, content, content_type in documents
            ],
        )

    def _post_study_notes(
        self,
        content: bytes,
        mode: str = "quick",
        language: str = "en",
    ):
        return self.client.post(
            "/learning/study-notes",
            data={"mode": mode, "language": language},
            files={"file": ("notes.pdf", content, "application/pdf")},
        )

    def _post_learning_tool(self, endpoint: str, content: bytes):
        return self.client.post(
            endpoint,
            files={"file": ("notes.pdf", content, "application/pdf")},
        )

    def test_pdf_text_and_history_are_sent_to_gemini_with_page_references(self) -> None:
        history = [{"role": "user", "content": "What topic should I focus on?"}]
        with patch.object(main, "GEMINI_API_KEY", "test-key"), patch.object(
            main,
            "_generate_with_gemini",
            return_value="PDF-based answer.",
        ) as gemini:
            response = self._post_pdf(
                self._create_pdf(),
                message="Summarize this document.",
                history=history,
            )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["reply"], "PDF-based answer.")
        self.assertEqual(response.json()["provider_used"], "gemini")
        self.assertEqual(response.json()["model"], "gemini-3.5-flash-lite")
        gemini.assert_called_once()
        messages = gemini.call_args.args[0]
        self.assertIn("[PDF page 1]", messages[1]["content"])
        self.assertIn("Text from attached PDF", messages[1]["content"])
        self.assertIn("What topic should I focus on?", messages[1]["content"])
        self.assertIn("Never invent facts or page numbers", messages[0]["content"])

    def test_multi_pdf_chat_preserves_document_identity_and_page_citations(self) -> None:
        pdfs = [
            ("doc-policy", "Policy A.pdf", self._create_pdf(), "application/pdf"),
            ("doc-handbook", "Handbook B.pdf", self._create_pdf(), "application/pdf"),
        ]
        extracted_pages = [
            [(2, "Policy A allows two remote days per week.")],
            [(4, "Handbook B allows three remote days per week.")],
        ]
        answer = (
            "Policy A allows two remote days [Policy A.pdf, Page 2], while "
            "Handbook B allows three [Handbook B.pdf, Page 4]. "
            "This unsupported statement [Unknown.pdf, Page 99] must be removed."
        )
        with patch.object(main, "GEMINI_API_KEY", "test-key"), patch.object(
            main,
            "_extract_pdf_pages",
            side_effect=extracted_pages,
        ), patch.object(
            main,
            "_generate_with_gemini",
            return_value=answer,
        ) as gemini:
            response = self._post_documents(
                pdfs,
                history=[{"role": "user", "content": "What policy applies?"}],
            )

        self.assertEqual(response.status_code, 200)
        payload = response.json()
        self.assertIn("[Policy A.pdf, Page 2]", payload["reply"])
        self.assertIn("[Handbook B.pdf, Page 4]", payload["reply"])
        self.assertNotIn("Unknown.pdf", payload["reply"])
        self.assertEqual(
            payload["sources"],
            [
                {
                    "document_id": "doc-policy",
                    "filename": "Policy A.pdf",
                    "pages": [2],
                },
                {
                    "document_id": "doc-handbook",
                    "filename": "Handbook B.pdf",
                    "pages": [4],
                },
            ],
        )
        self.assertEqual(payload["provider_used"], "gemini")
        prompt = gemini.call_args.args[0]
        self.assertIn("Policy A.pdf, Page 2", prompt[1]["content"])
        self.assertIn("Handbook B.pdf, Page 4", prompt[1]["content"])
        self.assertIn("compare them", prompt[0]["content"])
        self.assertIn("What policy applies?", prompt[1]["content"])

    def test_multi_pdf_chat_extracts_text_from_each_uploaded_file(self) -> None:
        answer = (
            "The first document covers cell structure [Cells.pdf, Page 1]. "
            "The second explains energy transfer [Energy.pdf, Page 1]."
        )
        with patch.object(main, "GEMINI_API_KEY", "test-key"), patch.object(
            main,
            "_generate_with_gemini",
            return_value=answer,
        ) as gemini:
            response = self._post_documents(
                [
                    (
                        "cells-id",
                        "Cells.pdf",
                        self._create_pdf("The cell membrane controls transport."),
                        "application/pdf",
                    ),
                    (
                        "energy-id",
                        "Energy.pdf",
                        self._create_pdf("Energy transfers through food chains."),
                        "application/pdf",
                    ),
                ],
                message="Summarize these documents.",
            )

        self.assertEqual(response.status_code, 200)
        prompt = gemini.call_args.args[0][1]["content"]
        self.assertIn("The cell membrane controls transport.", prompt)
        self.assertIn("Energy transfers through food chains.", prompt)
        self.assertEqual(len(response.json()["sources"]), 2)

    def test_multi_pdf_chat_accepts_direct_pdf_without_library_id(self) -> None:
        with patch.object(main, "GEMINI_API_KEY", "test-key"), patch.object(
            main,
            "_generate_with_gemini",
            return_value="The PDF covers learning goals [Direct.pdf, Page 1].",
        ):
            response = self._post_documents(
                [
                    (
                        None,
                        "Direct.pdf",
                        self._create_pdf("The PDF explains learning goals."),
                        "application/pdf",
                    )
                ],
                message="What does this PDF explain?",
            )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(
            response.json()["sources"],
            [{"document_id": None, "filename": "Direct.pdf", "pages": [1]}],
        )

    def test_multi_pdf_chat_rejects_non_pdf_files(self) -> None:
        with patch.object(main, "GEMINI_API_KEY", "test-key"), patch.object(
            main,
            "_generate_with_gemini",
        ) as gemini:
            response = self._post_documents(
                [(None, "notes.txt", b"not a PDF", "text/plain")]
            )

        self.assertEqual(response.status_code, 415)
        self.assertIn("notes.txt", response.json()["detail"])
        gemini.assert_not_called()

    def test_multi_pdf_chat_rejects_document_id_count_mismatch(self) -> None:
        response = self.client.post(
            "/chat/with-documents",
            data={
                "message": "Question",
                "history": "[]",
                "document_ids": "[]",
            },
            files=[
                (
                    "files",
                    ("notes.pdf", self._create_pdf(), "application/pdf"),
                )
            ],
        )

        self.assertEqual(response.status_code, 422)
        self.assertIn("one valid document ID", response.json()["detail"])

    def test_multi_pdf_chat_requires_at_least_one_file(self) -> None:
        response = self.client.post(
            "/chat/with-documents",
            data={
                "message": "Question",
                "history": "[]",
                "document_ids": "[]",
            },
        )

        self.assertEqual(response.status_code, 422)
        self.assertTrue(response.json()["detail"])

    def test_multi_pdf_chat_enforces_per_file_size_limit(self) -> None:
        with patch.object(main, "GEMINI_API_KEY", "test-key"), patch.object(
            main,
            "MAX_PDF_SIZE_BYTES",
            10,
        ), patch.object(main, "_generate_with_gemini") as gemini:
            response = self._post_documents(
                [
                    (
                        "large-doc",
                        "large.pdf",
                        self._create_pdf() + b"x" * 20,
                        "application/pdf",
                    )
                ]
            )

        self.assertEqual(response.status_code, 413)
        self.assertIn("large.pdf", response.json()["detail"])
        gemini.assert_not_called()

    def test_multi_pdf_chat_reports_empty_or_scanned_pdf_by_filename(self) -> None:
        with patch.object(main, "GEMINI_API_KEY", "test-key"), patch.object(
            main,
            "_generate_with_gemini",
        ) as gemini:
            response = self._post_documents(
                [
                    (
                        "scan-doc",
                        "scanned-notes.pdf",
                        self._create_pdf(text=None),
                        "application/pdf",
                    )
                ]
            )

        self.assertEqual(response.status_code, 422)
        self.assertIn("scanned-notes.pdf", response.json()["detail"])
        self.assertIn("OCR is not supported yet", response.json()["detail"])
        gemini.assert_not_called()

    def test_multi_pdf_chat_returns_gemini_quota_error(self) -> None:
        quota_error = main.ProviderError(
            "quota exceeded",
            quota_type="requests_per_day",
            api_code=429,
            api_status="RESOURCE_EXHAUSTED",
            retry_after_seconds=86400,
        )
        with patch.object(main, "GEMINI_API_KEY", "test-key"), patch.object(
            main,
            "_generate_with_gemini",
            side_effect=quota_error,
        ) as gemini:
            response = self._post_documents(
                [
                    (
                        "quota-doc",
                        "quota.pdf",
                        self._create_pdf("Quota relevant information."),
                        "application/pdf",
                    )
                ],
                message="What is relevant about the quota?",
            )

        self.assertEqual(response.status_code, 429)
        self.assertIn("requests-per-day quota is exhausted", response.json()["detail"])
        gemini.assert_called_once()

    def test_pdf_larger_than_4_mib_is_accepted_by_multipart_upload(self) -> None:
        pdf = self._create_pdf() + b" " * (5 * 1024 * 1024)
        with patch.object(main, "GEMINI_API_KEY", "test-key"), patch.object(
            main,
            "_generate_with_gemini",
            return_value="PDF-based answer.",
        ) as gemini:
            response = self._post_pdf(pdf)

        self.assertGreater(len(pdf), 4 * 1024 * 1024)
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["reply"], "PDF-based answer.")
        gemini.assert_called_once()

    def test_large_pdf_uses_one_request_with_page_referenced_excerpts(self) -> None:
        pages = [
            (1, "First important topic. " * 45),
            (2, "Second important topic. " * 45),
            (3, "Third important topic. " * 45),
        ]
        with patch.object(main, "_extract_pdf_pages", return_value=pages), patch.object(
            main,
            "_generate_with_gemini",
            return_value="Combined PDF answer.",
        ) as gemini:
            response = self._post_pdf(self._create_pdf())

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["reply"], "Combined PDF answer.")
        gemini.assert_called_once()
        prompt = gemini.call_args.args[0][1]["content"]
        for page_number in range(1, 4):
            self.assertIn(f"[PDF page {page_number}]", prompt)

    def test_pdf_question_sends_only_matching_chunks_to_gemini(self) -> None:
        pages = [
            (1, "The handbook introduces the company and its history."),
            (2, "Employees may request remote work two days per week."),
            (3, "The office cafeteria serves lunch from noon to two."),
        ]
        with patch.object(main, "GEMINI_API_KEY", "test-key"), patch.object(
            main,
            "_extract_pdf_pages",
            return_value=pages,
        ), patch.object(
            main,
            "_generate_with_gemini",
            return_value="Two days per week [PDF page 2].",
        ) as gemini:
            response = self._post_pdf(
                self._create_pdf(),
                message="How many days of remote work may employees request?",
            )

        self.assertEqual(response.status_code, 200)
        gemini.assert_called_once()
        prompt = gemini.call_args.args[0][1]["content"]
        self.assertIn("[PDF page 2]", prompt)
        self.assertIn("two days per week", prompt)
        self.assertNotIn("company and its history", prompt)
        self.assertNotIn("cafeteria", prompt)

    def test_pdf_with_no_relevant_text_does_not_use_general_knowledge(self) -> None:
        pages = [(1, "The annual report describes revenue and operating costs.")]
        with patch.object(main, "GEMINI_API_KEY", "test-key"), patch.object(
            main,
            "_extract_pdf_pages",
            return_value=pages,
        ), patch.object(main, "_generate_with_gemini") as gemini:
            response = self._post_pdf(
                self._create_pdf(),
                message="What is the password reset policy?",
            )

        self.assertEqual(response.status_code, 200)
        self.assertIn("I couldn't locate information", response.json()["reply"])
        self.assertIn("won't infer an answer from general knowledge", response.json()["reply"])
        gemini.assert_not_called()

    def test_learning_studio_generates_quick_and_detailed_notes_from_pdf(self) -> None:
        with patch.object(main, "GEMINI_API_KEY", "test-key"), patch.object(
            main,
            "_generate_with_gemini",
            side_effect=[
                "- Key concept [PDF page 1].\nSource pages: [PDF page 1]",
                "## Chapter 1\nDetailed explanation [PDF page 1].",
            ],
        ) as gemini:
            quick_response = self._post_study_notes(
                self._create_pdf("Key concept in the source document."),
                mode="quick",
            )
            detailed_response = self._post_study_notes(
                self._create_pdf("Key concept in the source document."),
                mode="detailed",
            )

        self.assertEqual(quick_response.status_code, 200)
        self.assertEqual(quick_response.json()["mode"], "quick")
        self.assertIn("Key concept", quick_response.json()["notes"])
        self.assertNotIn("[PDF page", quick_response.json()["notes"])
        self.assertNotIn("Source pages", quick_response.json()["notes"])
        self.assertEqual(detailed_response.status_code, 200)
        self.assertEqual(detailed_response.json()["mode"], "detailed")
        self.assertIn("Chapter 1", detailed_response.json()["notes"])
        self.assertNotIn("[PDF page", detailed_response.json()["notes"])
        self.assertEqual(gemini.call_count, 2)

        quick_prompt = gemini.call_args_list[0].args[0]
        self.assertIn("concise", quick_prompt[0]["content"])
        self.assertNotIn("[PDF page", quick_prompt[1]["content"])
        self.assertNotIn("Source pages", quick_prompt[1]["content"])
        self.assertIn("Do not include page numbers", quick_prompt[0]["content"])
        self.assertIn("mathematical formulas", quick_prompt[0]["content"])
        self.assertIn("Key concept in the source document.", quick_prompt[1]["content"])
        detailed_prompt = gemini.call_args_list[1].args[0]
        self.assertIn("comprehensive, structured", detailed_prompt[0]["content"])

    def test_learning_studio_keeps_math_and_removes_source_page_citations(self) -> None:
        generated = (
            "## Quadratic formula [PDF page 3]\n"
            "Use **x = (-b ± √(b² - 4ac)) / 2a**.\n"
            "- Page references: [PDF page 3]"
        )
        with patch.object(main, "GEMINI_API_KEY", "test-key"), patch.object(
            main,
            "_generate_with_gemini",
            return_value=generated,
        ), patch.object(
            main,
            "_extract_pdf_pages",
            return_value=[(3, "x = (-b ± √(b² - 4ac)) / 2a")],
        ):
            response = self._post_study_notes(self._create_pdf(), mode="detailed")

        self.assertEqual(response.status_code, 200)
        notes = response.json()["notes"]
        self.assertIn("x = (-b ± √(b² - 4ac)) / 2a", notes)
        self.assertNotIn("[PDF page", notes)
        self.assertNotIn("Page references", notes)
        self.assertNotIn("source_pages", response.json())

    def test_learning_studio_accepts_direct_multipart_pdf_upload(self) -> None:
        pdf = self._create_pdf("Direct upload source content.") + b" " * (
            5 * 1024 * 1024
        )
        with patch.object(main, "GEMINI_API_KEY", "test-key"), patch.object(
            main,
            "_generate_with_gemini",
            return_value="- Direct upload note [PDF page 1].",
        ) as gemini:
            response = self._post_study_notes(pdf, mode="quick")

        self.assertGreater(len(pdf), 4 * 1024 * 1024)
        self.assertEqual(response.status_code, 200)
        self.assertIn("Direct upload note", response.json()["notes"])
        self.assertNotIn("[PDF page", response.json()["notes"])
        gemini.assert_called_once()

    def test_learning_studio_preserves_quota_error_detail(self) -> None:
        quota_error = main.ProviderError(
            "quota exceeded",
            quota_type="requests_per_day",
            api_code=429,
            api_status="RESOURCE_EXHAUSTED",
        )
        with patch.object(main, "GEMINI_API_KEY", "test-key"), patch.object(
            main,
            "_generate_with_gemini",
            side_effect=quota_error,
        ):
            response = self._post_study_notes(self._create_pdf(), mode="detailed")

        self.assertEqual(response.status_code, 429)
        self.assertIn("requests-per-day quota is exhausted", response.json()["detail"])
        self.assertIn("daily quota to reset", response.json()["detail"])

    def test_learning_studio_batches_large_pdf_notes(self) -> None:
        pages = [
            (page, f"Chapter {page} concept. " + "source detail, " * 110)
            for page in range(1, 14)
        ]
        with patch.object(main, "GEMINI_API_KEY", "test-key"), patch.object(
            main,
            "_extract_pdf_pages",
            return_value=pages,
        ), patch.object(
            main,
            "_generate_with_gemini",
            side_effect=["Notes for the first pages.", "Notes for the final pages."],
        ) as gemini:
            response = self._post_study_notes(self._create_pdf())

        self.assertEqual(response.status_code, 200)
        self.assertEqual(gemini.call_count, 2)
        first_prompt = gemini.call_args_list[0].args[0][1]["content"]
        final_prompt = gemini.call_args_list[1].args[0][1]["content"]
        self.assertIn("Chapter 1 concept.", first_prompt)
        self.assertIn("Chapter 13 concept.", final_prompt)
        self.assertNotIn("[PDF page", first_prompt)
        self.assertNotIn("[PDF page", final_prompt)
        self.assertNotIn("Source pages", response.json()["notes"])

    def test_learning_studio_rejects_unsupported_mode_and_language(self) -> None:
        with patch.object(main, "GEMINI_API_KEY", "test-key"), patch.object(
            main,
            "_generate_with_gemini",
        ) as gemini:
            mode_response = self._post_study_notes(
                self._create_pdf(),
                mode="flashcards",
            )
            language_response = self._post_study_notes(
                self._create_pdf(),
                language="ta",
            )

        self.assertEqual(mode_response.status_code, 422)
        self.assertIn("quick or detailed", mode_response.json()["detail"])
        self.assertEqual(language_response.status_code, 422)
        self.assertIn("English only", language_response.json()["detail"])
        gemini.assert_not_called()

    def test_exam_preparation_returns_grounded_question_groups(self) -> None:
        exam_data = {
            "two_mark": [
                {
                    "question": "Define a variable [PDF page 2].",
                    "answer": "A named value (p. 2).",
                }
            ],
            "five_mark": [
                {
                    "question": "Explain variable scope.",
                    "answer": "Scope defines where a variable is available.",
                }
            ],
            "ten_thirteen_mark": [
                {
                    "marks": 13,
                    "question": "Discuss the type system.",
                    "answer": "The source describes its type rules.",
                }
            ],
            "mcqs": [
                {
                    "question": "Which describes a variable?",
                    "options": ["Named value", "Loop", "Function", "Comment"],
                    "correct_answer": "Named value",
                    "explanation": "The document defines a variable as a named value.",
                }
            ],
        }
        with patch.object(main, "GEMINI_API_KEY", "test-key"), patch.object(
            main,
            "_generate_with_gemini",
            return_value=json.dumps(exam_data),
        ) as gemini:
            response = self._post_learning_tool(
                "/learning/exam-preparation",
                self._create_pdf("A variable is a named value. Variables have scope."),
            )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["two_mark"][0]["answer"], "A named value.")
        self.assertNotIn("[PDF page", response.text)
        self.assertNotIn("(p. 2)", response.text)
        self.assertEqual(response.json()["ten_thirteen_mark"][0]["marks"], 13)
        self.assertEqual(len(response.json()["mcqs"][0]["options"]), 4)
        gemini.assert_called_once()
        prompt = gemini.call_args.args[0]
        self.assertIn("strictly from the supplied PDF text", prompt[0]["content"])
        self.assertIn("Do not include page numbers", prompt[0]["content"])
        self.assertIn("A variable is a named value", prompt[1]["content"])
        self.assertNotIn("[PDF page", prompt[1]["content"])

    def test_exam_preparation_rejects_invalid_mcq_structure(self) -> None:
        exam_data = {
            "two_mark": [],
            "five_mark": [],
            "ten_thirteen_mark": [],
            "mcqs": [
                {
                    "question": "Question?",
                    "options": ["A", "B", "C"],
                    "correct_answer": "A",
                    "explanation": "Source-supported explanation.",
                }
            ],
        }
        with patch.object(main, "GEMINI_API_KEY", "test-key"), patch.object(
            main,
            "_generate_with_gemini",
            return_value=json.dumps(exam_data),
        ):
            response = self._post_learning_tool(
                "/learning/exam-preparation",
                self._create_pdf(),
            )

        self.assertEqual(response.status_code, 422)
        self.assertIn("four distinct options", response.json()["detail"])

    def test_mind_map_returns_hierarchical_source_grounded_branches(self) -> None:
        mind_map_data = {
            "central_topic": "Cell structure [PDF page 1]",
            "branches": [
                {
                    "title": "Cell membrane",
                    "details": "Controls movement of substances [PDF page 1]",
                    "children": [
                        {
                            "title": "Transport",
                            "details": "The source describes transport.",
                            "children": [],
                        }
                    ],
                }
            ],
        }
        with patch.object(main, "GEMINI_API_KEY", "test-key"), patch.object(
            main,
            "_generate_with_gemini",
            return_value=(
                "Here is the requested mind map:\n"
                f"```json\n{json.dumps(mind_map_data)}\n```\n"
                "It follows the supplied PDF."
            ),
        ) as gemini:
            response = self._post_learning_tool(
                "/learning/mind-map",
                self._create_pdf("Cell structure includes a membrane."),
            )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["central_topic"], "Cell structure")
        branch = response.json()["branches"][0]
        self.assertEqual(branch["title"], "Cell membrane")
        self.assertEqual(branch["children"][0]["title"], "Transport")
        serialized = response.text
        self.assertNotIn("[PDF page", serialized)
        self.assertNotIn("Source pages", serialized)
        self.assertIn("Do not include page numbers", gemini.call_args.args[0][0]["content"])
        self.assertEqual(
            gemini.call_args.kwargs["response_schema"].required,
            ["central_topic", "branches"],
        )

    def test_mind_map_rejects_invalid_structured_output(self) -> None:
        with patch.object(main, "GEMINI_API_KEY", "test-key"), patch.object(
            main,
            "_generate_with_gemini",
            return_value='{"central_topic": "Topic", "branches": [',
        ):
            response = self._post_learning_tool(
                "/learning/mind-map",
                self._create_pdf(),
            )

        self.assertEqual(response.status_code, 422)
        self.assertIn("malformed JSON", response.json()["detail"])

    def test_mind_map_rejects_missing_required_fields(self) -> None:
        with patch.object(main, "GEMINI_API_KEY", "test-key"), patch.object(
            main,
            "_generate_with_gemini",
            return_value=json.dumps({"central_topic": "Cell structure"}),
        ):
            response = self._post_learning_tool(
                "/learning/mind-map",
                self._create_pdf("Cell structure includes a membrane."),
            )

        self.assertEqual(response.status_code, 422)
        self.assertIn("missing required field(s): branches", response.json()["detail"])

    def test_mind_map_rejects_missing_topic_fields(self) -> None:
        mind_map_data = {
            "central_topic": "Cell structure",
            "branches": [{"title": "Cell membrane", "children": []}],
        }
        with patch.object(main, "GEMINI_API_KEY", "test-key"), patch.object(
            main,
            "_generate_with_gemini",
            return_value=json.dumps(mind_map_data),
        ):
            response = self._post_learning_tool(
                "/learning/mind-map",
                self._create_pdf("Cell structure includes a membrane."),
            )

        self.assertEqual(response.status_code, 422)
        self.assertIn("missing required field(s): details", response.json()["detail"])

    def test_mind_map_does_not_unwrap_an_unrelated_json_object(self) -> None:
        mind_map_data = {
            "central_topic": "Cell structure",
            "branches": [
                {"title": "Cell membrane", "details": "", "children": []}
            ],
        }
        with patch.object(main, "GEMINI_API_KEY", "test-key"), patch.object(
            main,
            "_generate_with_gemini",
            return_value=json.dumps({"result": mind_map_data}),
        ):
            response = self._post_learning_tool(
                "/learning/mind-map",
                self._create_pdf("Cell structure includes a membrane."),
            )

        self.assertEqual(response.status_code, 422)
        self.assertIn("missing required field(s)", response.json()["detail"])

    def test_gemini_failure_returns_an_error_without_fallback(self) -> None:
        with patch.object(main, "GEMINI_API_KEY", "test-key"), patch.object(
            main,
            "_generate_with_gemini",
            side_effect=main.ProviderError(
                "quota exceeded",
                quota_type="requests_per_day",
                api_code=429,
                api_status="RESOURCE_EXHAUSTED",
                retry_after_seconds=86400,
            ),
        ) as gemini:
            response = self._post_pdf(self._create_pdf())

        self.assertEqual(response.status_code, 429)
        self.assertIn("requests-per-day quota is exhausted", response.json()["detail"])
        self.assertIn("daily quota to reset", response.json()["detail"])
        self.assertEqual(response.headers["Retry-After"], "86400")
        gemini.assert_called_once()

    def test_pdf_chat_fails_when_key_is_missing(self) -> None:
        with patch.object(main, "GEMINI_API_KEY", ""), patch.object(
            main,
            "_generate_with_gemini",
        ) as gemini:
            response = self._post_pdf(self._create_pdf())

        self.assertEqual(response.status_code, 503)
        self.assertIn("GEMINI_API_KEY is not configured", response.json()["detail"])
        gemini.assert_not_called()

    def test_invalid_pdf_is_rejected_without_calling_gemini(self) -> None:
        with patch.object(main, "GEMINI_API_KEY", "test-key"), patch.object(
            main,
            "_generate_with_gemini",
        ) as gemini:
            response = self._post_pdf(b"not a PDF")

        self.assertEqual(response.status_code, 422)
        self.assertIn("valid, unencrypted PDF", response.json()["detail"])
        gemini.assert_not_called()

    def test_pdf_without_extractable_text_reports_ocr_limit(self) -> None:
        with patch.object(main, "GEMINI_API_KEY", "test-key"), patch.object(
            main,
            "_generate_with_gemini",
        ) as gemini:
            response = self._post_pdf(self._create_pdf(text=None))

        self.assertEqual(response.status_code, 422)
        self.assertIn("OCR is not supported yet", response.json()["detail"])
        gemini.assert_not_called()

    def test_oversized_pdf_is_rejected(self) -> None:
        with patch.object(main, "GEMINI_API_KEY", "test-key"), patch.object(
            main,
            "MAX_PDF_SIZE_BYTES",
            10,
        ):
            response = self._post_pdf(b"%PDF-1.7 " + b"x" * 10)

        self.assertEqual(response.status_code, 413)
        self.assertIn("100 MB or smaller", response.json()["detail"])

    def test_upload_over_100_mib_is_rejected_before_reading(self) -> None:
        class OversizedUpload:
            filename = "notes.pdf"
            content_type = "application/pdf"
            size = main.MAX_PDF_SIZE_BYTES + 1

            def __init__(self) -> None:
                self.closed = False
                self.read_called = False

            async def close(self) -> None:
                self.closed = True

            async def read(self, size: int = -1) -> bytes:
                self.read_called = True
                return b""

        upload = OversizedUpload()
        with patch.object(main, "GEMINI_API_KEY", "test-key"):
            with self.assertRaises(main.HTTPException) as raised:
                asyncio.run(
                    main.chat_with_pdf(
                        message="Summarize this document.",
                        file=upload,
                        history="[]",
                    )
                )

        self.assertEqual(raised.exception.status_code, 413)
        self.assertEqual(raised.exception.detail, "PDF files must be 100 MB or smaller.")
        self.assertTrue(upload.closed)
        self.assertFalse(upload.read_called)

    def test_text_processing_limit_is_not_reported_as_upload_too_large(self) -> None:
        pages = [(1, "x" * 1_000_000)]
        with patch.object(main, "GEMINI_API_KEY", "test-key"), patch.object(
            main,
            "PDF_MAX_CHUNKS",
            1,
        ), patch.object(
            main,
            "_extract_pdf_pages",
            return_value=pages,
        ), patch.object(main, "_generate_with_gemini") as gemini:
            response = self._post_pdf(self._create_pdf())

        self.assertEqual(response.status_code, 422)
        self.assertIn("too much text", response.json()["detail"])
        gemini.assert_not_called()

    def test_invalid_history_is_rejected(self) -> None:
        response = self.client.post(
            "/chat/with-pdf",
            data={"message": "Question", "history": "not-json"},
            files={"file": ("notes.pdf", self._create_pdf(), "application/pdf")},
        )

        self.assertEqual(response.status_code, 422)
        self.assertEqual(response.json()["detail"], "Chat history must be valid JSON.")


if __name__ == "__main__":
    unittest.main()
