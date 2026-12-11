"use client";

import { useMemo, useRef, useState } from "react";
import type {
  PointerEvent as ReactPointerEvent,
  ReactNode,
  WheelEvent as ReactWheelEvent,
} from "react";
import Link from "next/link";
import {
  AlertCircle,
  ArrowLeft,
  BookOpen,
  Check,
  Copy,
  FileText,
  FolderOpen,
  GraduationCap,
  LoaderCircle,
  Minus,
  Network,
  Plus,
  RefreshCw,
  Sparkles,
  Upload,
  X,
} from "lucide-react";
import AuthGuard from "@/components/auth-guard";
import { useDocuments } from "../context/DocumentContext";

type NotesMode = "quick" | "detailed";
type SourceMode = "library" | "upload";
type StudioTool = "notes" | "exam" | "mind-map";
type ExamQuestion = {
  question: string;
  answer: string;
  marks?: 2 | 5 | 10 | 13;
};
type ExamMcq = {
  question: string;
  options: string[];
  correct_answer: string;
  explanation: string;
};
type ExamPreparation = {
  two_mark: ExamQuestion[];
  five_mark: ExamQuestion[];
  ten_thirteen_mark: ExamQuestion[];
  mcqs: ExamMcq[];
};
type MindMapNode = {
  title: string;
  details: string;
  children: MindMapNode[];
};
type MindMapData = { central_topic: string; branches: MindMapNode[] };
type PositionedMindMapNode = {
  id: string;
  node: MindMapNode;
  depth: number;
  x: number;
  y: number;
  parentId: string | null;
};

const NOTES_LANGUAGE = "en";
const MAX_PDF_SIZE_BYTES = 100 * 1024 * 1024;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isExamPreparation(value: unknown): value is ExamPreparation {
  if (!isRecord(value)) {
    return false;
  }
  const isQuestionGroup = (group: unknown) =>
    Array.isArray(group) &&
    group.every(
      (item) =>
        isRecord(item) &&
        typeof item.question === "string" &&
        typeof item.answer === "string",
    );
  const mcqsAreValid =
    Array.isArray(value.mcqs) &&
    value.mcqs.every(
      (item) =>
        isRecord(item) &&
        typeof item.question === "string" &&
        Array.isArray(item.options) &&
        item.options.length === 4 &&
        item.options.every((option) => typeof option === "string") &&
        typeof item.correct_answer === "string" &&
        typeof item.explanation === "string",
    );
  return (
    isQuestionGroup(value.two_mark) &&
    isQuestionGroup(value.five_mark) &&
    isQuestionGroup(value.ten_thirteen_mark) &&
    mcqsAreValid
  );
}

function isMindMapNode(value: unknown, depth = 1): value is MindMapNode {
  return (
    depth <= 4 &&
    isRecord(value) &&
    typeof value.title === "string" &&
    value.title.trim().length > 0 &&
    typeof value.details === "string" &&
    Array.isArray(value.children) &&
    value.children.length <= 10 &&
    value.children.every((child) => isMindMapNode(child, depth + 1))
  );
}

function isMindMapData(value: unknown): value is MindMapData {
  return (
    isRecord(value) &&
    typeof value.central_topic === "string" &&
    value.central_topic.trim().length > 0 &&
    Array.isArray(value.branches) &&
    value.branches.length > 0 &&
    value.branches.length <= 12 &&
    value.branches.every((branch) => isMindMapNode(branch))
  );
}

function renderInline(text: string): ReactNode[] {
  return text.split(/(\*\*.+?\*\*)/g).map((part, index) => {
    if (part.startsWith("**") && part.endsWith("**")) {
      return <strong key={index}>{part.slice(2, -2)}</strong>;
    }
    return part;
  });
}

function renderNotes(markdown: string): ReactNode[] {
  const lines = markdown.split(/\r?\n/);
  const content: ReactNode[] = [];
  let index = 0;

  while (index < lines.length) {
    const line = lines[index].trim();
    if (!line) {
      index += 1;
      continue;
    }

    const heading = /^(#{1,4})\s+(.+)$/.exec(line);
    if (heading) {
      const HeadingTag = heading[1].length <= 2 ? "h2" : "h3";
      content.push(
        <HeadingTag
          key={`heading-${index}`}
          className={
            HeadingTag === "h2"
              ? "mt-8 text-xl font-bold tracking-tight text-slate-900 first:mt-0"
              : "mt-5 text-base font-semibold text-slate-800"
          }
        >
          {renderInline(heading[2])}
        </HeadingTag>,
      );
      index += 1;
      continue;
    }

    if (/^[-*]\s+/.test(line)) {
      const items: string[] = [];
      while (index < lines.length && /^[-*]\s+/.test(lines[index].trim())) {
        items.push(lines[index].trim().replace(/^[-*]\s+/, ""));
        index += 1;
      }
      content.push(
        <ul
          key={`list-${index}`}
          className="mt-3 list-disc space-y-2 pl-5 text-sm leading-7 text-slate-700 marker:text-indigo-500"
        >
          {items.map((item, itemIndex) => (
            <li key={`${index}-${itemIndex}`}>{renderInline(item)}</li>
          ))}
        </ul>,
      );
      continue;
    }

    const paragraph: string[] = [line];
    index += 1;
    while (
      index < lines.length &&
      lines[index].trim() &&
      !/^(#{1,4})\s+/.test(lines[index].trim()) &&
      !/^[-*]\s+/.test(lines[index].trim())
    ) {
      paragraph.push(lines[index].trim());
      index += 1;
    }
    content.push(
      <p
        key={`paragraph-${index}`}
        className="mt-3 text-sm leading-7 text-slate-700"
      >
        {renderInline(paragraph.join(" "))}
      </p>,
    );
  }

  return content;
}

function getMindMapLayout(
  mindMap: MindMapData,
  collapsed: Set<string>,
): { nodes: PositionedMindMapNode[]; width: number; height: number } {
  const nodeWidth = 242;
  const nodeHeight = 88;
  const horizontalSpacing = 320;
  const margin = 48;
  const rowSpacing = 172;
  const nodes: PositionedMindMapNode[] = [];
  let nextLeaf = 0;
  let maxDepth = 0;

  const visit = (
    node: MindMapNode,
    id: string,
    depth: number,
    parentId: string | null,
  ): number => {
    maxDepth = Math.max(maxDepth, depth);
    const children = collapsed.has(id) ? [] : node.children;
    const childCenters = children.map((child, index) =>
      visit(child, `${id}.${index}`, depth + 1, id),
    );
    const centerX = childCenters.length
      ? (childCenters[0] + childCenters[childCenters.length - 1]) / 2
      : margin + nodeWidth / 2 + nextLeaf++ * horizontalSpacing;
    const x = centerX - nodeWidth / 2;
    const y = margin + depth * rowSpacing;
    nodes.push({
      id,
      node,
      depth,
      x,
      y,
      parentId,
    });
    return centerX;
  };

  visit(
    {
      title: mindMap.central_topic,
      details: "",
      children: mindMap.branches,
    },
    "root",
    0,
    null,
  );
  const leafCount = Math.max(1, nextLeaf);
  const naturalWidth =
    margin * 2 + nodeWidth + (leafCount - 1) * horizontalSpacing;
  const width = Math.max(600, naturalWidth);
  const horizontalOffset = (width - naturalWidth) / 2;
  for (const node of nodes) {
    node.x += horizontalOffset;
  }
  return {
    nodes,
    width,
    height: Math.max(
      520,
      margin * 2 + nodeHeight + maxDepth * rowSpacing,
    ),
  };
}

function wrappedSvgLines(text: string, limit: number, maxLines = 2): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let line = "";
  for (const word of words) {
    const candidate = line ? `${line} ${word}` : word;
    if (candidate.length > limit && line) {
      lines.push(line);
      line = word;
      if (lines.length === maxLines) {
        break;
      }
    } else {
      line = candidate;
    }
  }
  if (line && lines.length < maxLines) {
    lines.push(line);
  }
  if (words.join(" ").length > lines.join(" ").length && lines.length) {
    const last = lines.length - 1;
    lines[last] = `${lines[last].replace(/[.…]+$/, "")}...`;
  }
  return lines;
}

function MindMapDiagram({ mindMap }: { mindMap: MindMapData }) {
  const svgRef = useRef<SVGSVGElement>(null);
  const viewportRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<{
    x: number;
    y: number;
    panX: number;
    panY: number;
  } | null>(null);
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 24, y: 20 });
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);
  const layout = useMemo(
    () => getMindMapLayout(mindMap, collapsed),
    [mindMap, collapsed],
  );

  function toggleNode(id: string) {
    setCollapsed((current) => {
      const next = new Set(current);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  }

  function handleWheel(event: ReactWheelEvent<SVGSVGElement>) {
    if (!event.ctrlKey && !event.metaKey) {
      return;
    }
    event.preventDefault();
    setZoom((current) =>
      Math.min(2.2, Math.max(0.55, current * (event.deltaY < 0 ? 1.1 : 0.9))),
    );
  }

  function startPan(event: ReactPointerEvent<SVGSVGElement>) {
    if ((event.target as Element).closest("[data-map-node]")) {
      return;
    }
    dragRef.current = {
      x: event.clientX,
      y: event.clientY,
      panX: pan.x,
      panY: pan.y,
    };
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function movePan(event: ReactPointerEvent<SVGSVGElement>) {
    if (!dragRef.current) {
      return;
    }
    setPan({
      x: dragRef.current.panX + event.clientX - dragRef.current.x,
      y: dragRef.current.panY + event.clientY - dragRef.current.y,
    });
  }

  async function exportPng() {
    const svg = svgRef.current;
    if (!svg) {
      return;
    }
    setExporting(true);
    setExportError(null);
    const clone = svg.cloneNode(true) as SVGSVGElement;
    clone.setAttribute("xmlns", "http://www.w3.org/2000/svg");
    clone.setAttribute("width", String(layout.width));
    clone.setAttribute("height", String(layout.height));
    clone.setAttribute("viewBox", `0 0 ${layout.width} ${layout.height}`);
    clone.style.background = "#f8fafc";
    clone.querySelector("#mind-map-content")?.setAttribute(
      "transform",
      "translate(24 20) scale(1)",
    );

    const imageUrl = URL.createObjectURL(
      new Blob([new XMLSerializer().serializeToString(clone)], {
        type: "image/svg+xml;charset=utf-8",
      }),
    );
    try {
      const image = new Image();
      await new Promise<void>((resolve, reject) => {
        image.onload = () => resolve();
        image.onerror = () => reject(new Error("Could not render the mind map."));
        image.src = imageUrl;
      });
      const canvas = document.createElement("canvas");
      canvas.width = layout.width * 2;
      canvas.height = layout.height * 2;
      const context = canvas.getContext("2d");
      if (!context) {
        throw new Error("Image export isn't available in this browser.");
      }
      context.scale(2, 2);
      context.fillStyle = "#f8fafc";
      context.fillRect(0, 0, layout.width, layout.height);
      context.drawImage(image, 0, 0, layout.width, layout.height);
      const png = await new Promise<Blob>((resolve, reject) => {
        canvas.toBlob((blob) => {
          if (blob) {
            resolve(blob);
          } else {
            reject(new Error("Could not export the mind map image."));
          }
        }, "image/png");
      });
      const downloadUrl = URL.createObjectURL(png);
      const link = document.createElement("a");
      link.href = downloadUrl;
      link.download = "knowflow-mind-map.png";
      link.click();
      URL.revokeObjectURL(downloadUrl);
    } catch (error) {
      setExportError(
        error instanceof Error ? error.message : "Could not export the image.",
      );
    } finally {
      URL.revokeObjectURL(imageUrl);
      setExporting(false);
    }
  }

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs text-slate-500">
          Scroll to browse · Ctrl+scroll to zoom · Drag to pan · Select a branch to expand or collapse
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setZoom((current) => Math.max(0.55, current - 0.15))}
            className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50"
            aria-label="Zoom out"
          >
            <Minus size={16} />
          </button>
          <button
            type="button"
            onClick={() => setZoom((current) => Math.min(2.2, current + 0.15))}
            className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50"
            aria-label="Zoom in"
          >
            <Plus size={16} />
          </button>
          <button
            type="button"
            onClick={() => {
              setZoom(1);
              setPan({ x: 24, y: 20 });
              if (viewportRef.current) {
                viewportRef.current.scrollTo({ top: 0, left: 0 });
              }
            }}
            className="min-h-9 rounded-lg border border-slate-200 px-3 text-xs font-semibold text-slate-600 hover:bg-slate-50"
          >
            Reset view
          </button>
          <button
            type="button"
            disabled={exporting}
            onClick={() => void exportPng()}
            className="inline-flex min-h-9 items-center gap-2 rounded-lg bg-indigo-600 px-3 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
          >
            {exporting ? (
              <LoaderCircle size={14} className="animate-spin" />
            ) : (
              <FileText size={14} />
            )}
            {exporting ? "Exporting..." : "Export PNG"}
          </button>
        </div>
      </div>
      {exportError && (
        <p role="alert" className="mb-3 text-sm text-red-700">
          {exportError}
        </p>
      )}
      <div
        ref={viewportRef}
        className="h-[540px] overflow-auto rounded-xl border border-slate-200 bg-slate-50"
      >
        <svg
          ref={svgRef}
          viewBox={`0 0 ${layout.width} ${layout.height}`}
          width={layout.width}
          height={layout.height}
          role="img"
          aria-label={`Mind map: ${mindMap.central_topic}`}
          className="max-w-none cursor-grab touch-none active:cursor-grabbing"
          onWheel={handleWheel}
          onPointerDown={startPan}
          onPointerMove={movePan}
          onPointerUp={() => {
            dragRef.current = null;
          }}
          onPointerCancel={() => {
            dragRef.current = null;
          }}
        >
          <rect width={layout.width} height={layout.height} fill="#f8fafc" />
          <g
            id="mind-map-content"
            transform={`translate(${pan.x} ${pan.y}) scale(${zoom})`}
          >
            {layout.nodes
              .filter((parent) =>
                layout.nodes.some((candidate) => candidate.parentId === parent.id),
              )
              .map((parent) => {
                const children = layout.nodes.filter(
                  (candidate) => candidate.parentId === parent.id,
                );
                const parentCenterX = parent.x + 121;
                const parentBottomY = parent.y + 88;
                const childTopY = children[0].y;
                const branchY = parentBottomY + (childTopY - parentBottomY) / 2;
                const childCenters = children.map((child) => child.x + 121);
                const minChildX = Math.min(...childCenters);
                const maxChildX = Math.max(...childCenters);
                const path =
                  children.length === 1
                    ? `M ${parentCenterX} ${parentBottomY} V ${childTopY}`
                    : [
                        `M ${parentCenterX} ${parentBottomY} V ${branchY}`,
                        `M ${minChildX} ${branchY} H ${maxChildX}`,
                        ...children.map(
                          (child) =>
                            `M ${child.x + 121} ${branchY} V ${child.y}`,
                        ),
                      ].join(" ");
                return (
                  <path
                    key={`edges-${parent.id}`}
                    d={path}
                    fill="none"
                    stroke={parent.depth === 0 ? "#a5b4fc" : "#cbd5e1"}
                    strokeWidth="2"
                  />
                );
              })}
            {layout.nodes.map((positioned) => {
              const isRoot = positioned.id === "root";
              const hasChildren = positioned.node.children.length > 0;
              const titleLines = wrappedSvgLines(positioned.node.title, 27, 2);
              const detailLines = wrappedSvgLines(positioned.node.details, 34, 2);
              const levelStyle = isRoot
                ? { fill: "#4338ca", stroke: "#4338ca", text: "#ffffff", detail: "#e0e7ff" }
                : positioned.depth === 1
                  ? { fill: "#eef2ff", stroke: "#a5b4fc", text: "#312e81", detail: "#6366a1" }
                  : positioned.depth === 2
                    ? { fill: "#ecfeff", stroke: "#67e8f9", text: "#164e63", detail: "#0e7490" }
                    : positioned.depth === 3
                      ? { fill: "#f0fdf4", stroke: "#86efac", text: "#14532d", detail: "#4d7c0f" }
                      : { fill: "#fff7ed", stroke: "#fdba74", text: "#7c2d12", detail: "#9a3412" };
              return (
                <g
                  key={positioned.id}
                  data-map-node
                  transform={`translate(${positioned.x} ${positioned.y})`}
                  role={hasChildren ? "button" : undefined}
                  tabIndex={hasChildren ? 0 : undefined}
                  aria-label={
                    hasChildren
                      ? `${collapsed.has(positioned.id) ? "Expand" : "Collapse"} ${positioned.node.title}`
                      : positioned.node.title
                  }
                  onPointerDown={(event) => event.stopPropagation()}
                  onClick={() => hasChildren && toggleNode(positioned.id)}
                  onKeyDown={(event) => {
                    if (hasChildren && (event.key === "Enter" || event.key === " ")) {
                      event.preventDefault();
                      toggleNode(positioned.id);
                    }
                  }}
                  style={{ cursor: hasChildren ? "pointer" : "default" }}
                >
                  <title>{positioned.node.title}</title>
                  <rect
                    width="242"
                    height="88"
                    rx="15"
                    fill={levelStyle.fill}
                    stroke={levelStyle.stroke}
                    strokeWidth="1.5"
                  />
                  <text
                    x="16"
                    y={titleLines.length > 1 ? 24 : 30}
                    fill={levelStyle.text}
                    fontSize={isRoot ? "15" : "13"}
                    fontWeight="700"
                    fontFamily="Arial, sans-serif"
                  >
                    {titleLines.map((line, index) => (
                      <tspan key={index} x="16" dy={index === 0 ? 0 : 17}>
                        {line}
                      </tspan>
                    ))}
                  </text>
                  {detailLines.map((line, index) => (
                    <text
                      key={index}
                      x="16"
                      y={titleLines.length > 1 ? 61 + index * 14 : 54 + index * 14}
                      fill={levelStyle.detail}
                      fontSize="10"
                      fontFamily="Arial, sans-serif"
                    >
                      {line}
                    </text>
                  ))}
                  {hasChildren && (
                    <>
                      <circle
                        cx="222"
                        cy="18"
                        r="11"
                        fill={isRoot ? "#ffffff" : "#ffffff"}
                      />
                      <text
                        x="222"
                        y="22"
                        textAnchor="middle"
                        fill="#4338ca"
                        fontSize="13"
                        fontWeight="700"
                        fontFamily="Arial, sans-serif"
                      >
                        {collapsed.has(positioned.id) ? "+" : "−"}
                      </text>
                    </>
                  )}
                </g>
              );
            })}
          </g>
        </svg>
      </div>
    </div>
  );
}

export default function LearningStudioPage() {
  const { documents, getDocumentFile } = useDocuments();
  const pdfDocuments = useMemo(
    () =>
      documents.filter(
        (document) =>
          document.name.toLowerCase().endsWith(".pdf") ||
          document.type.toLowerCase() === "application/pdf",
      ),
    [documents],
  );

  const [selectedDocumentId, setSelectedDocumentId] = useState("");
  const [sourceMode, setSourceMode] = useState<SourceMode>("library");
  const [uploadedPdf, setUploadedPdf] = useState<File | null>(null);
  const [tool, setTool] = useState<StudioTool>("notes");
  const [mode, setMode] = useState<NotesMode>("quick");
  const [notes, setNotes] = useState<string | null>(null);
  const [generatedMode, setGeneratedMode] = useState<NotesMode | null>(null);
  const [examPreparation, setExamPreparation] =
    useState<ExamPreparation | null>(null);
  const [mindMap, setMindMap] = useState<MindMapData | null>(null);
  const [expandedAnswers, setExpandedAnswers] = useState<Set<string>>(new Set());
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copyLabel, setCopyLabel] = useState("Copy notes");
  const pdfInputRef = useRef<HTMLInputElement>(null);

  const selectedDocument =
    pdfDocuments.find((document) => document.id === selectedDocumentId) ??
    pdfDocuments[0] ??
    null;
  const selectedFile =
    sourceMode === "upload"
      ? uploadedPdf
      : getDocumentFile(selectedDocument?.id ?? null);
  const toolTitle =
    tool === "notes"
      ? "Your study notes"
      : tool === "exam"
        ? "Exam preparation"
        : "Your mind map";
  const generatedOutputExists =
    (tool === "notes" && notes !== null) ||
    (tool === "exam" && examPreparation !== null) ||
    (tool === "mind-map" && mindMap !== null);
  const questionGroups = examPreparation
    ? [
        {
          key: "two_mark",
          title: "2-mark questions",
          description: "Short answers focused on key terms and facts",
          items: examPreparation.two_mark,
        },
        {
          key: "five_mark",
          title: "5-mark questions",
          description: "Structured answers covering the main points",
          items: examPreparation.five_mark,
        },
        {
          key: "ten_thirteen_mark",
          title: "10/13-mark questions",
          description: "Detailed answers organized around the source",
          items: examPreparation.ten_thirteen_mark,
        },
      ]
    : [];

  const formatFileSize = (size: number) =>
    size >= 1024 * 1024
      ? `${(size / (1024 * 1024)).toFixed(1)} MB`
      : `${(size / 1024).toFixed(1)} KB`;

  function clearGeneratedNotes() {
    setNotes(null);
    setGeneratedMode(null);
    setExamPreparation(null);
    setMindMap(null);
    setExpandedAnswers(new Set());
    setError(null);
    setCopyLabel("Copy notes");
  }

  async function submitPdfRequest(
    endpoint: string,
    fields: Record<string, string> = {},
  ): Promise<Record<string, unknown> | null> {
    if (isLoading) {
      return null;
    }

    const file = selectedFile;
    if (sourceMode === "library" && !selectedDocument) {
      setError("Choose a PDF from your document library first.");
      return null;
    }
    if (!file) {
      setError(sourceMode === "upload"
        ? "Choose a PDF to upload before generating notes."
        : "This PDF's original file is not available in this browser session. Re-upload it from the Documents Library to generate notes.");
      return null;
    }
    if (file.size > MAX_PDF_SIZE_BYTES) {
      setError("PDF files must be 100 MB or smaller.");
      return null;
    }

    setError(null);
    setIsLoading(true);

    try {
      const formData = new FormData();
      formData.append("file", file);
      for (const [key, value] of Object.entries(fields)) {
        formData.append(key, value);
      }

      const response = await fetch(`http://127.0.0.1:8000${endpoint}`, {
        method: "POST",
        body: formData,
      });

      let payload: unknown;
      try {
        payload = await response.json();
      } catch {
        throw new Error("The learning service returned an unreadable response.");
      }

      if (!response.ok) {
        const detail =
          isRecord(payload) && typeof payload.detail === "string"
            ? payload.detail
            : undefined;
        throw new Error(
          response.status >= 500
            ? "This study tool couldn't respond right now. Check that the backend is running, then try again."
            : detail ?? "This study tool couldn't complete the request. Please try again.",
        );
      }

      if (!isRecord(payload)) {
        throw new Error("The learning service returned an unexpected response.");
      }
      return payload;
    } catch (requestError) {
      setError(
        requestError instanceof TypeError
          ? "I couldn't connect to the backend. Check that it is running, then try again."
          : requestError instanceof Error
            ? requestError.message
            : "Something went wrong. Please try again.",
      );
      return null;
    } finally {
      setIsLoading(false);
    }
  }

  async function generateNotes() {
    setCopyLabel("Copy notes");
    const payload = await submitPdfRequest("/learning/study-notes", {
      mode,
      language: NOTES_LANGUAGE,
    });
    if (!payload) {
      return;
    }
    if (typeof payload.notes !== "string" || !payload.notes.trim()) {
      setError("The notes service returned an empty response.");
      return;
    }
    setNotes(payload.notes.trim());
    setGeneratedMode(mode);
  }

  async function generateExamPreparation() {
    setExpandedAnswers(new Set());
    const payload = await submitPdfRequest("/learning/exam-preparation");
    if (!payload) {
      return;
    }
    if (!isExamPreparation(payload)) {
      setError("The exam preparation service returned an unexpected response.");
      return;
    }
    setExamPreparation(payload);
  }

  async function generateMindMap() {
    const payload = await submitPdfRequest("/learning/mind-map");
    if (!payload) {
      return;
    }
    if (!isMindMapData(payload)) {
      setError(
        "The generated mind map is missing a valid topic or branches. Please regenerate it.",
      );
      return;
    }
    setMindMap(payload);
  }

  function generateCurrentTool() {
    if (tool === "notes") {
      void generateNotes();
    } else if (tool === "exam") {
      void generateExamPreparation();
    } else {
      void generateMindMap();
    }
  }

  function handlePdfSelection(file: File | undefined) {
    if (!file) {
      return;
    }

    const isPdf =
      file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf");
    if (!isPdf) {
      setError("That file isn't a PDF. Choose a PDF document and try again.");
      return;
    }
    if (file.size > MAX_PDF_SIZE_BYTES) {
      setError("PDF files must be 100 MB or smaller.");
      return;
    }

    setUploadedPdf(file);
    setSourceMode("upload");
    clearGeneratedNotes();
  }

  function removeUploadedPdf() {
    setUploadedPdf(null);
    setSourceMode("library");
    clearGeneratedNotes();
    if (pdfInputRef.current) {
      pdfInputRef.current.value = "";
    }
  }

  async function copyNotes() {
    if (!notes) {
      return;
    }
    try {
      await navigator.clipboard.writeText(notes);
      setCopyLabel("Copied");
    } catch {
      setError("Could not copy notes. Check clipboard permissions and try again.");
    }
  }

  return (
    <AuthGuard>
      <main className="min-h-screen bg-[#f7f8fc] px-5 py-7 text-slate-900 sm:px-8 lg:px-10">
        <div className="mx-auto max-w-7xl">
          <Link
            href="/"
            className="mb-7 inline-flex items-center gap-2 text-sm font-medium text-slate-500 transition hover:text-indigo-600"
          >
            <ArrowLeft size={16} />
            Back to Dashboard
          </Link>

          <header className="mb-8 flex flex-col justify-between gap-5 sm:flex-row sm:items-end">
            <div>
              <div className="mb-3 inline-flex items-center gap-2 rounded-full border border-indigo-100 bg-indigo-50 px-3 py-1.5 text-xs font-semibold text-indigo-700">
                <GraduationCap size={15} />
                Learning Studio
              </div>
              <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">
                Prepare for exams from your PDF.
              </h1>
              <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-500">
                Create revision notes, exam questions, and a visual map using
                only your selected document.
              </p>
            </div>
          </header>

          <div className="grid items-start gap-6 xl:grid-cols-[340px_minmax(0,1fr)]">
            <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
              <div className="mb-5 flex items-center gap-3">
                <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600">
                  <BookOpen size={21} />
                </div>
                <div>
                  <h2 className="font-bold">Choose a study tool</h2>
                  <p className="mt-1 text-xs text-slate-500">
                    Start with any PDF in your library
                  </p>
                </div>
              </div>

              <div className="mb-6 grid grid-cols-3 gap-2">
                {[
                  { id: "notes" as const, label: "Notes", icon: BookOpen },
                  { id: "exam" as const, label: "Exam prep", icon: Check },
                  { id: "mind-map" as const, label: "Mind map", icon: Network },
                ].map(({ id, label, icon: Icon }) => (
                  <button
                    key={id}
                    type="button"
                    aria-pressed={tool === id}
                    disabled={isLoading}
                    onClick={() => {
                      setTool(id);
                      setError(null);
                    }}
                    className={`flex min-h-[68px] flex-col items-center justify-center gap-1.5 rounded-xl border px-1 text-[11px] font-semibold transition ${
                      tool === id
                        ? "border-indigo-300 bg-indigo-50 text-indigo-700 ring-2 ring-indigo-100"
                        : "border-slate-200 text-slate-600 hover:border-indigo-200 hover:bg-slate-50"
                    }`}
                  >
                    <Icon size={17} />
                    {label}
                  </button>
                ))}
              </div>

              <span className="mb-2 block text-sm font-semibold text-slate-700">
                Source document
              </span>
              <div className="mb-3 grid grid-cols-2 gap-2">
                <button
                  type="button"
                  aria-pressed={sourceMode === "library"}
                  disabled={isLoading}
                  onClick={() => {
                    setSourceMode("library");
                    clearGeneratedNotes();
                  }}
                  className={`min-h-10 rounded-lg border px-3 text-xs font-semibold transition ${
                    sourceMode === "library"
                      ? "border-indigo-300 bg-indigo-50 text-indigo-700"
                      : "border-slate-200 text-slate-600 hover:bg-slate-50"
                  }`}
                >
                  Document library
                </button>
                <button
                  type="button"
                  aria-pressed={sourceMode === "upload"}
                  disabled={isLoading}
                  onClick={() => {
                    setSourceMode("upload");
                    clearGeneratedNotes();
                    pdfInputRef.current?.click();
                  }}
                  className={`min-h-10 rounded-lg border px-3 text-xs font-semibold transition ${
                    sourceMode === "upload"
                      ? "border-indigo-300 bg-indigo-50 text-indigo-700"
                      : "border-slate-200 text-slate-600 hover:bg-slate-50"
                  }`}
                >
                  <span className="inline-flex items-center gap-1.5">
                    <Upload size={14} />
                    Upload PDF
                  </span>
                </button>
              </div>

              {sourceMode === "library" && pdfDocuments.length > 0 ? (
                <>
                  <select
                    id="learning-document"
                    value={selectedDocument?.id ?? ""}
                    disabled={isLoading}
                    onChange={(event) => {
                      setSelectedDocumentId(event.target.value);
                      clearGeneratedNotes();
                    }}
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-3 text-sm text-slate-800 outline-none transition focus:border-indigo-400 focus:ring-4 focus:ring-indigo-100"
                  >
                    {pdfDocuments.map((document) => (
                      <option key={document.id} value={document.id}>
                        {document.name}
                        {document.file ? "" : " — re-upload required"}
                      </option>
                    ))}
                  </select>
                  <Link
                    href="/documents"
                    className="mt-2 inline-flex min-h-9 items-center gap-2 rounded-lg px-2 text-xs font-semibold text-indigo-600 transition hover:bg-indigo-50 hover:text-indigo-800"
                  >
                    <FolderOpen size={15} />
                    Open Documents Library
                  </Link>
                </>
              ) : sourceMode === "library" ? (
                <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-4">
                  <p className="text-sm font-semibold text-slate-700">
                    No PDFs in your library
                  </p>
                  <p className="mt-1 text-xs leading-5 text-slate-500">
                    Add a PDF to Documents Library before generating study
                    notes.
                  </p>
                  <Link
                    href="/documents"
                    className="mt-3 inline-flex min-h-10 items-center rounded-lg px-1 text-sm font-semibold text-indigo-600 hover:text-indigo-800"
                  >
                    Open Documents Library
                  </Link>
                </div>
              ) : uploadedPdf ? (
                <div className="flex items-center gap-3 rounded-xl border border-indigo-100 bg-indigo-50/60 p-3">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-white text-indigo-600">
                    <FileText size={19} />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold text-slate-800">
                      {uploadedPdf.name}
                    </p>
                    <p className="mt-1 text-xs text-slate-500">
                      {formatFileSize(uploadedPdf.size)}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => pdfInputRef.current?.click()}
                    disabled={isLoading}
                    className="rounded-lg p-2 text-slate-500 transition hover:bg-white hover:text-indigo-700 disabled:opacity-50"
                    aria-label="Replace selected PDF"
                    title="Replace PDF"
                  >
                    <RefreshCw size={16} />
                  </button>
                  <button
                    type="button"
                    onClick={removeUploadedPdf}
                    disabled={isLoading}
                    className="rounded-lg p-2 text-slate-500 transition hover:bg-white hover:text-red-600 disabled:opacity-50"
                    aria-label="Remove selected PDF"
                    title="Remove PDF"
                  >
                    <X size={17} />
                  </button>
                </div>
              ) : (
                <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-4">
                  <p className="text-sm font-semibold text-slate-700">
                    Choose a PDF to upload
                  </p>
                  <p className="mt-1 text-xs leading-5 text-slate-500">
                    PDF files up to 100 MB. The file is processed for this
                    request and not stored permanently.
                  </p>
                  <button
                    type="button"
                    onClick={() => pdfInputRef.current?.click()}
                    disabled={isLoading}
                    className="mt-3 inline-flex min-h-10 items-center gap-2 rounded-lg bg-white px-3 text-sm font-semibold text-indigo-600 shadow-sm ring-1 ring-slate-200 transition hover:bg-indigo-50"
                  >
                    <Upload size={15} />
                    Browse for PDF
                  </button>
                </div>
              )}

              {sourceMode === "library" && selectedDocument && !selectedDocument.file && (
                <div className="mt-3 flex gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs leading-5 text-amber-800">
                  <AlertCircle size={16} className="mt-0.5 shrink-0" />
                  <p>
                    This library entry has no local PDF attached. Files are not
                    stored permanently; re-upload it from the{" "}
                    <Link
                      href="/documents"
                      className="font-semibold underline underline-offset-2"
                    >
                      Documents Library
                    </Link>
                    .
                  </p>
                </div>
              )}

              {tool === "notes" && <fieldset className="mt-6">
                <legend className="mb-2 text-sm font-semibold text-slate-700">
                  Note style
                </legend>
                <div className="grid gap-2">
                  {[
                    {
                      value: "quick" as const,
                      title: "Quick Notes",
                      description: "Key ideas in concise revision bullets",
                    },
                    {
                      value: "detailed" as const,
                      title: "Detailed Notes",
                      description: "Structured explanations by chapter and topic",
                    },
                  ].map((option) => (
                    <button
                      key={option.value}
                      type="button"
                      aria-pressed={mode === option.value}
                      disabled={isLoading}
                      onClick={() => {
                        setMode(option.value);
                        clearGeneratedNotes();
                      }}
                      className={`rounded-xl border p-3 text-left transition ${
                        mode === option.value
                          ? "border-indigo-300 bg-indigo-50/70 ring-2 ring-indigo-100"
                          : "border-slate-200 hover:border-indigo-200 hover:bg-slate-50"
                      }`}
                    >
                      <span className="block text-sm font-semibold text-slate-800">
                        {option.title}
                      </span>
                      <span className="mt-1 block text-xs leading-5 text-slate-500">
                        {option.description}
                      </span>
                    </button>
                  ))}
                </div>
              </fieldset>}

              <div className="mt-5 rounded-xl bg-slate-50 p-3 text-xs leading-5 text-slate-500">
                Generated content uses the selected PDF only. Page citations
                are omitted; PDF files are processed for the request and are
                not stored permanently.
              </div>

              <button
                type="button"
                onClick={generateCurrentTool}
                disabled={isLoading || !selectedFile}
                className="mt-5 flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {isLoading ? (
                  <LoaderCircle size={17} className="animate-spin" />
                ) : generatedOutputExists ? (
                  <RefreshCw size={17} />
                ) : (
                  <Sparkles size={17} />
                )}
                {isLoading
                  ? "Generating..."
                  : `${generatedOutputExists ? "Regenerate" : "Generate"} ${
                      tool === "notes"
                        ? `${mode === "quick" ? "Quick" : "Detailed"} Notes`
                        : tool === "exam"
                          ? "Exam Preparation"
                          : "Mind Map"
                    }`}
              </button>
            </section>

            <section className="min-h-[520px] overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
              <div className="flex flex-col justify-between gap-3 border-b border-slate-100 px-5 py-4 sm:flex-row sm:items-center sm:px-7">
                <div>
                  <h2 className="font-bold text-slate-900">{toolTitle}</h2>
                  <p className="mt-1 text-xs text-slate-500">
                    {tool === "notes" && notes && generatedMode
                      ? `${generatedMode === "quick" ? "Quick" : "Detailed"} notes`
                      : tool === "exam" && examPreparation
                        ? "Questions and answers based on your document"
                        : tool === "mind-map" && mindMap
                          ? "Select a branch to expand or collapse"
                          : "Generated content will appear here"}
                  </p>
                </div>
                {tool === "notes" && notes && (
                  <button
                    type="button"
                    onClick={() => void copyNotes()}
                    className="inline-flex min-h-10 items-center justify-center gap-2 rounded-lg border border-slate-200 px-3 text-sm font-semibold text-slate-600 transition hover:border-indigo-200 hover:bg-indigo-50 hover:text-indigo-700"
                  >
                    {copyLabel === "Copied" ? (
                      <Check size={16} />
                    ) : (
                      <Copy size={16} />
                    )}
                    {copyLabel}
                  </button>
                )}
              </div>

              <div className="p-5 sm:p-7">
                {error && (
                  <div
                    role="alert"
                    className="mb-5 flex gap-3 rounded-xl border border-red-200 bg-red-50 p-4 text-sm leading-6 text-red-800"
                  >
                    <AlertCircle size={18} className="mt-0.5 shrink-0" />
                    <p>{error}</p>
                  </div>
                )}

                {isLoading ? (
                  <div
                    className="flex min-h-[360px] flex-col items-center justify-center text-center"
                    role="status"
                    aria-live="polite"
                  >
                    <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-indigo-50 text-indigo-600">
                      <LoaderCircle size={27} className="animate-spin" />
                    </div>
                    <h3 className="mt-5 font-semibold text-slate-800">
                      {tool === "notes"
                        ? "Preparing your notes"
                        : tool === "exam"
                          ? "Building your exam set"
                          : "Mapping the key ideas"}
                    </h3>
                    <p className="mt-2 max-w-sm text-sm leading-6 text-slate-500">
                      Reading the document and organizing its key concepts.
                    </p>
                  </div>
                ) : tool === "notes" && notes ? (
                  <article className="max-w-3xl">{renderNotes(notes)}</article>
                ) : tool === "exam" && examPreparation ? (
                  <div className="space-y-8">
                    {questionGroups.map((group) => (
                      <section key={group.key}>
                        <div className="mb-3">
                          <h3 className="text-lg font-bold text-slate-900">
                            {group.title}
                          </h3>
                          <p className="mt-1 text-xs text-slate-500">
                            {group.description}
                          </p>
                        </div>
                        {group.items.length ? (
                          <div className="space-y-3">
                            {group.items.map((item, index) => {
                              const answerId = `${group.key}-${index}`;
                              const isExpanded = expandedAnswers.has(answerId);
                              return (
                                <article
                                  key={answerId}
                                  className="rounded-xl border border-slate-200 p-4"
                                >
                                  <div className="flex items-start gap-3">
                                    <span className="flex h-7 min-w-7 items-center justify-center rounded-lg bg-indigo-50 px-1 text-xs font-bold text-indigo-700">
                                      {group.key === "ten_thirteen_mark"
                                        ? `${item.marks}m`
                                        : `Q${index + 1}`}
                                    </span>
                                    <div className="min-w-0 flex-1">
                                      <h4 className="text-sm font-semibold leading-6 text-slate-800">
                                        {item.question}
                                      </h4>
                                      <button
                                        type="button"
                                        aria-expanded={isExpanded}
                                        onClick={() =>
                                          setExpandedAnswers((current) => {
                                            const next = new Set(current);
                                            if (next.has(answerId)) {
                                              next.delete(answerId);
                                            } else {
                                              next.add(answerId);
                                            }
                                            return next;
                                          })
                                        }
                                        className="mt-2 min-h-9 text-xs font-semibold text-indigo-600 hover:text-indigo-800"
                                      >
                                        {isExpanded ? "Hide answer" : "Show answer"}
                                      </button>
                                      {isExpanded && (
                                        <p className="mt-2 whitespace-pre-wrap border-l-2 border-indigo-200 pl-3 text-sm leading-7 text-slate-600">
                                          {item.answer}
                                        </p>
                                      )}
                                    </div>
                                  </div>
                                </article>
                              );
                            })}
                          </div>
                        ) : (
                          <p className="rounded-xl border border-dashed border-slate-200 p-4 text-sm text-slate-500">
                            No supported questions in this category were found
                            in the selected document.
                          </p>
                        )}
                      </section>
                    ))}

                    <section>
                      <div className="mb-3">
                        <h3 className="text-lg font-bold text-slate-900">
                          Multiple-choice questions
                        </h3>
                        <p className="mt-1 text-xs text-slate-500">
                          Four options with the correct answer and explanation
                        </p>
                      </div>
                      {examPreparation.mcqs.length ? (
                        <div className="space-y-3">
                          {examPreparation.mcqs.map((item, index) => {
                            const answerId = `mcq-${index}`;
                            const isExpanded = expandedAnswers.has(answerId);
                            return (
                              <article
                                key={answerId}
                                className="rounded-xl border border-slate-200 p-4"
                              >
                                <h4 className="text-sm font-semibold leading-6 text-slate-800">
                                  {index + 1}. {item.question}
                                </h4>
                                <ol className="mt-3 space-y-2 text-sm text-slate-600">
                                  {item.options.map((option, optionIndex) => (
                                    <li key={`${answerId}-${optionIndex}`}>
                                      <span className="mr-2 font-semibold text-slate-400">
                                        {String.fromCharCode(65 + optionIndex)}.
                                      </span>
                                      {option}
                                    </li>
                                  ))}
                                </ol>
                                <button
                                  type="button"
                                  aria-expanded={isExpanded}
                                  onClick={() =>
                                    setExpandedAnswers((current) => {
                                      const next = new Set(current);
                                      if (next.has(answerId)) {
                                        next.delete(answerId);
                                      } else {
                                        next.add(answerId);
                                      }
                                      return next;
                                    })
                                  }
                                  className="mt-3 min-h-9 text-xs font-semibold text-indigo-600 hover:text-indigo-800"
                                >
                                  {isExpanded ? "Hide answer" : "Show answer"}
                                </button>
                                {isExpanded && (
                                  <div className="mt-2 space-y-1 border-l-2 border-indigo-200 pl-3 text-sm leading-6 text-slate-600">
                                    <p>
                                      <strong>Correct answer:</strong>{" "}
                                      {item.correct_answer}
                                    </p>
                                    <p>{item.explanation}</p>
                                  </div>
                                )}
                              </article>
                            );
                          })}
                        </div>
                      ) : (
                        <p className="rounded-xl border border-dashed border-slate-200 p-4 text-sm text-slate-500">
                          No supported multiple-choice questions were found in
                          the selected document.
                        </p>
                      )}
                    </section>
                  </div>
                ) : tool === "mind-map" && mindMap ? (
                  <MindMapDiagram mindMap={mindMap} />
                ) : (
                  <div className="flex min-h-[360px] flex-col items-center justify-center rounded-xl border border-dashed border-slate-200 bg-slate-50/70 px-6 text-center">
                    <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-white text-indigo-600 shadow-sm">
                      {tool === "mind-map" ? (
                        <Network size={25} />
                      ) : selectedFile ? (
                        <FileText size={25} />
                      ) : (
                        <BookOpen size={25} />
                      )}
                    </div>
                    <h3 className="mt-5 font-semibold text-slate-800">
                      {selectedFile
                        ? "Ready to generate"
                        : "Start with a PDF"}
                    </h3>
                    <p className="mt-2 max-w-sm text-sm leading-6 text-slate-500">
                      {selectedFile
                        ? tool === "notes"
                          ? `Choose ${mode === "quick" ? "Quick Notes" : "Detailed Notes"} to generate a study guide.`
                          : tool === "exam"
                            ? "Generate important mark-wise questions, answers, and multiple-choice questions."
                            : "Generate a connected visual map of topics and concepts."
                        : "Choose a PDF from your library or upload one here. Scanned image PDFs are not supported yet."}
                    </p>
                  </div>
                )}
              </div>
            </section>
          </div>
          <input
            ref={pdfInputRef}
            type="file"
            accept="application/pdf,.pdf"
            className="hidden"
            onChange={(event) => {
              handlePdfSelection(event.currentTarget.files?.[0]);
              event.currentTarget.value = "";
            }}
          />
        </div>
      </main>
    </AuthGuard>
  );
}
