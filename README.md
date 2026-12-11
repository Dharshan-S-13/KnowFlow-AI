# KnowFlow AI

**Your AI-powered learning and document assistant.**

KnowFlow AI is an AI-powered learning platform designed to help students understand documents, prepare for examinations, create study notes, and organize knowledge using artificial intelligence.

It combines document-based AI chat with automated study tools in one platform.

## Features

### 1. AI Assistant
- Ask questions and receive AI-generated answers.
- Powered by Google Gemini.
- Ask questions about uploaded PDF documents.
- Select multiple PDFs from Documents Library and ask questions across them.
- Get document-grounded answers with filename and page citations.

### 2. Documents Library
- Upload and manage learning documents.
- View document metadata.
- Search and organize uploaded documents.
- Supports PDF and other document formats in the library interface.

### 3. Learning Studio

Turn PDF documents into learning materials.

**Notes**
- Quick Notes
- Detailed Notes

**Exam Preparation**
- 2-mark questions and answers.
- 5-mark questions and answers.
- 10/13-mark questions and answers.
- Multiple-choice questions (MCQs).

**Mind Maps**
- Generate mind maps from PDF content.
- Hierarchical top-to-bottom layout.
- Expand and collapse branches.
- Pan and zoom.
- Export mind maps as PNG images.

### 4. Authentication
- Firebase Authentication.
- Email and password sign-in.
- Google sign-in.
- User-specific profiles.

## Technology Stack

| Component | Technology |
|---|---|
| Frontend | Next.js |
| UI | React, TypeScript, Tailwind CSS |
| Backend | Python, FastAPI |
| AI Model | Google Gemini |
| Authentication | Firebase Authentication |
| Database | Cloud Firestore |
| Icons | Lucide React |

## Project Architecture

```text
KnowFlow-AI/
│
├── backend/
│   ├── main.py
│   ├── test_main.py
│   └── .env
│
├── src/
│   ├── app/
│   │   ├── assistant/
│   │   ├── documents/
│   │   ├── learning-studio/
│   │   └── page.tsx
│   │
│   ├── components/
│   ├── context/
│   └── lib/
│
├── public/
├── .env.local
├── package.json
└── README.md
```

*This is a simplified overview of the project structure.*

## Getting Started

### Prerequisites

- Node.js and npm
- Python
- Git
- Firebase project
- Google Gemini API key

### 1. Clone the repository

```bash
git clone https://github.com/Dharshan-S-13/KnowFlow-AI.git
```

Navigate into the project:

```bash
cd KnowFlow-AI
```

### 2. Install frontend dependencies

```bash
npm install
```

### 3. Configure Firebase

Create a `.env.local` file in the project root.

Add your Firebase configuration:

```env
NEXT_PUBLIC_FIREBASE_API_KEY=
NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN=
NEXT_PUBLIC_FIREBASE_PROJECT_ID=
NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET=
NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID=
NEXT_PUBLIC_FIREBASE_APP_ID=
NEXT_PUBLIC_FIREBASE_MEASUREMENT_ID=
```

Fill in the values from your Firebase project settings.

### 4. Configure Gemini API

Create a `.env` file inside the `backend` directory.

```env
GEMINI_API_KEY=your_gemini_api_key
```

Get an API key from:

https://aistudio.google.com/apikey

Never commit API keys or environment files to GitHub.

### 5. Start the backend

From the project root:

```bash
python -m venv backend/.venv
```

Activate the virtual environment in Windows PowerShell:

```powershell
.\backend\.venv\Scripts\Activate.ps1
```

Install the backend dependencies required by the project:

```bash
pip install fastapi uvicorn httpx python-dotenv google-genai pypdf python-multipart
```

Start FastAPI:

```bash
python -m uvicorn backend.main:app --reload --host 127.0.0.1 --port 8000
```

Backend API documentation:

http://127.0.0.1:8000/docs

### 6. Start the frontend

Open another terminal in the project root:

```bash
npm run dev
```

Open KnowFlow AI:

http://localhost:3000

## Current Storage Limitations

- Firebase Firestore stores user profiles and document metadata.
- PDF file contents are not permanently stored in cloud storage.
- Documents Library currently retains uploaded PDF files in browser memory during the active session.
- AI Assistant and Learning Studio can access those files through shared application context.
- After a browser refresh or sign-out, files may need to be uploaded again.
- Multi-document Assistant requests send the selected PDF files directly to the local FastAPI backend for in-memory processing; the backend does not persist them.
- Direct PDF upload in Learning Studio is supported.
- Firebase Storage and Supabase are not currently configured.

## Development Commands

Run the frontend:

```bash
npm run dev
```

Build the frontend:

```bash
npm run build
```

Run backend tests:

```bash
python -m pytest backend/test_main.py
```

Check Git changes:

```bash
git status
```

## Security

- Keep API keys in environment files.
- Never expose Gemini API keys in frontend code.
- Do not commit `.env` or `.env.local`.
- Use Firebase Authentication and user-specific Firestore security rules.

## Future Improvements

- Persistent document storage.
- OCR for handwritten notes and scanned PDFs.
- Flashcard generation.
- Mock examination system.
- Revision timetable.
- Weak-topic analysis.
- Multilingual learning support, including Tamil.
- Export study materials to PDF, DOCX, and other formats.
- Custom AI learning agents.

## Project Goal

The goal of KnowFlow AI is to make learning more interactive, accessible, and efficient by transforming ordinary documents into personalized learning experiences.

**Understand better. Learn smarter. Prepare confidently.**

---

Developed as an AI-powered learning platform.

**GitHub:** https://github.com/Dharshan-S-13/KnowFlow-AI