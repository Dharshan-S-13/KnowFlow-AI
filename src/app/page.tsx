
"use client";
import { useDocuments } from "./context/DocumentContext";
import AuthGuard from "@/components/auth-guard";
import { auth } from "@/lib/firebase";
import { useRouter } from "next/navigation";
import { logOut } from "@/lib/auth";
import { useMemo, useRef, useState } from "react";
import {
  Activity,
  ArrowDownToLine,
  ArrowRight,
  BookOpen,
  BrainCircuit,
  CheckCircle2,
  ChevronDown,
  Clock3,
  FileText,
  FolderOpen,
  GraduationCap,
  LayoutDashboard,
  Library,
  MessageSquare,
  MoreHorizontal,
  Plus,
  Search,
  Settings2,
  Sparkles,
  Upload,
  X,
  Menu,
} from "lucide-react";

const initialNotebooks = [
  {
    title: "Computer Science",
    subject: "Programming & Technology",
    files: 12,
    updated: "Updated 2 hours ago",
    color: "bg-blue-50 text-blue-600",
    icon: "code",
  },
  {
    title: "Business Studies",
    subject: "Management & Economics",
    files: 8,
    updated: "Updated yesterday",
    color: "bg-amber-50 text-amber-600",
    icon: "business",
  },
  {
    title: "Biology Notes",
    subject: "Science & Research",
    files: 6,
    updated: "Updated 2 days ago",
    color: "bg-emerald-50 text-emerald-600",
    icon: "biology",
  },
];

const navigation = [
  { label: "Overview", icon: LayoutDashboard },
  { label: "My notebooks", icon: Library },
  { label: "Documents", icon: FolderOpen },
  { label: "AI assistant", icon: MessageSquare },
  { label: "Learning Studio", icon: GraduationCap },
  { label: "Revision center", icon: BrainCircuit },
];

export default function Home() {
  const { addDocuments } = useDocuments();
  const router = useRouter();
  const handleLogout = async () => {
  try {
    await logOut();
    router.replace("/login");
  } catch (error) {
    console.error("Logout failed:", error);
  }
};
  const [activeNav, setActiveNav] = useState("Overview");
  const [search, setSearch] = useState("");
  const [notebooks, setNotebooks] = useState(initialNotebooks);
  const [selectedFiles, setSelectedFiles] = useState<string[]>([]);
  const [showUpload, setShowUpload] = useState(false);
  const [mobileMenu, setMobileMenu] = useState(false);
  const [notice, setNotice] = useState("");
  const fileInput = useRef<HTMLInputElement>(null);

  const filteredNotebooks = useMemo(
    () =>
      notebooks.filter((notebook) =>
        `${notebook.title} ${notebook.subject}`
          .toLowerCase()
          .includes(search.toLowerCase())
      ),
    [notebooks, search]
  );

  function createNotebook() {
    const title = `New notebook ${notebooks.length + 1}`;
    setNotebooks((current) => [
      ...current,
      {
        title,
        subject: "Your new workspace",
        files: 0,
        updated: "Created just now",
        color: "bg-violet-50 text-violet-600",
        icon: "new",
      },
    ]);
    setNotice(`${title} created successfully`);
  }
function handleFiles(files: FileList | null) {
  if (!files || files.length === 0) return;

  const MAX_FILE_SIZE = 100 * 1024 * 1024;

  const allowedExtensions = new Set([
    ".pdf", ".doc", ".docx", ".txt", ".rtf",
    ".odt", ".md", ".ppt", ".pptx", ".odp",
    ".xls", ".xlsx", ".csv", ".tsv", ".ods",
    ".jpg", ".jpeg", ".png", ".webp", ".tiff",
    ".mp3", ".wav", ".m4a", ".aac",
    ".mp4", ".mov", ".webm",
    ".html", ".json", ".xml",
  ]);

  const valid: File[] = [];
  let oversized = 0;
  let unsupported = 0;

  Array.from(files).forEach((file) => {
    const extension = file.name
      .slice(file.name.lastIndexOf("."))
      .toLowerCase();

    if (file.size > MAX_FILE_SIZE) {
      oversized++;
    } else if (!allowedExtensions.has(extension)) {
      unsupported++;
    } else {
      valid.push(file);
    }
  });

  if (valid.length > 0) {
    addDocuments(valid);

    setSelectedFiles((current) => [
      ...current,
      ...valid.map((file) => file.name),
    ]);

    setShowUpload(true);
  }

  const messages = [];

  if (valid.length > 0) {
    messages.push(`${valid.length} file(s) selected`);
  }

  if (oversized > 0) {
    messages.push(`${oversized} file(s) exceeded 100 MB`);
  }

  if (unsupported > 0) {
    messages.push(`${unsupported} unsupported file(s)`);
  }

  setNotice(messages.join(" • "));
}

  const SidebarContent = () => (
    <div className="flex h-full flex-col">
      <div className="flex h-20 items-center gap-3 px-6">
        <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-600 text-white shadow-lg shadow-indigo-200">
          <BrainCircuit size={23} />
        </div>
        <div>
          <div className="text-lg font-bold tracking-tight text-slate-900">
            KnowFlow<span className="text-indigo-600"> AI</span>
          </div>
          <div className="text-[10px] font-semibold uppercase tracking-[0.18em] text-slate-400">
            Your knowledge space
          </div>
        </div>
        <button
          onClick={() => setMobileMenu(false)}
          className="ml-auto rounded-lg p-2 text-slate-400 lg:hidden"
          aria-label="Close menu"
        >
          <X size={19} />
        </button>
      </div>

      <div className="px-4 pt-5">
        <button
          onClick={createNotebook}
          className="flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-3 text-sm font-semibold text-white shadow-md shadow-indigo-100 transition hover:bg-indigo-700"
        >
          <Plus size={18} />
          Create notebook
        </button>
      </div>

      <div className="px-6 pb-3 pt-9 text-[10px] font-bold uppercase tracking-[0.16em] text-slate-400">
        Workspace
      </div>

    
<nav className="space-y-1 px-3">
  {navigation.map(({ label, icon: Icon }) => (
    <button
      key={label}
      onClick={() => {
        setActiveNav(label);
        setMobileMenu(false);

        if (label === "Documents") {
          router.push("/documents");
        } else if (label === "AI assistant") {
          router.push("/assistant");
        } else if (label === "Learning Studio") {
          router.push("/learning-studio");
        }
      }}
      className={`flex w-full items-center gap-3 rounded-xl px-4 py-3 text-sm font-medium transition ${
        activeNav === label
          ? "bg-indigo-50 text-indigo-700"
          : "text-slate-500 hover:bg-slate-50 hover:text-slate-900"
      }`}
    >
      <Icon size={19} />
      {label}
    </button>
  ))}
</nav>

      <div className="px-6 pb-3 pt-9 text-[10px] font-bold uppercase tracking-[0.16em] text-slate-400">
        Personal
      </div>

      <nav className="space-y-1 px-3">
        <button
          onClick={() => setNotice("Activity center is coming soon")}
          className="flex w-full items-center gap-3 rounded-xl px-4 py-3 text-sm font-medium text-slate-500 hover:bg-slate-50"
        >
          <Activity size={19} />
          Activity
        </button>
        <button
          onClick={() => setNotice("Settings are coming soon")}
          className="flex w-full items-center gap-3 rounded-xl px-4 py-3 text-sm font-medium text-slate-500 hover:bg-slate-50"
        >
          <Settings2 size={19} />
          Settings
        </button>
      </nav>

      <div className="mt-auto p-4">
        <div className="rounded-2xl border border-indigo-100 bg-indigo-50/70 p-4">
          <div className="mb-2 flex items-center gap-2 text-indigo-700">
            <Sparkles size={17} />
            <span className="text-xs font-bold">KnowFlow AI</span>
          </div>
          <p className="text-xs leading-5 text-slate-600">
            Turn your documents into knowledge. Learn smarter every day.
          </p>
          <div className="mt-3 flex items-center gap-1 text-[11px] font-semibold text-indigo-600">
            Your learning companion <ArrowRight size={13} />
          </div>
        </div>
      </div>
    </div>
  );

  return (
  <AuthGuard>
    <div className="min-h-screen bg-[#f7f8fc] text-slate-900">
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-[260px] border-r border-slate-200/80 bg-white lg:block">
        <SidebarContent />
      </aside>

      {mobileMenu && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <button
            className="absolute inset-0 bg-slate-950/30"
            onClick={() => setMobileMenu(false)}
            aria-label="Close navigation"
          />
          <aside className="absolute inset-y-0 left-0 w-[280px] bg-white shadow-2xl">
            <SidebarContent />
          </aside>
        </div>
      )}

      <main className="min-h-screen lg:pl-[260px]">
        <header className="sticky top-0 z-20 flex h-[76px] items-center justify-between border-b border-slate-200/80 bg-white/90 px-5 backdrop-blur-xl sm:px-8 lg:px-10">
          <div className="flex items-center gap-3">
            <button
              onClick={() => setMobileMenu(true)}
              className="rounded-lg p-2 text-slate-600 hover:bg-slate-100 lg:hidden"
              aria-label="Open navigation"
            >
              <Menu size={21} />
            </button>
            <div>
              <p className="text-xs text-slate-400">Workspace / Overview</p>
              <h1 className="text-sm font-bold text-slate-800">
                My workspace
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <div className="hidden h-10 w-64 items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 sm:flex">
              <Search size={17} className="text-slate-400" />
              <input
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Search notebooks..."
                className="w-full bg-transparent text-xs outline-none placeholder:text-slate-400"
              />
              <span className="text-[10px] text-slate-400">/</span>
            </div>
            <div className="flex items-center gap-3">
  <div className="flex items-center gap-3">
  <div className="hidden text-right sm:block">
    <p className="text-xs font-semibold text-slate-800">
      {auth.currentUser?.displayName || "KnowFlow User"}
    </p>
    <p className="text-[10px] text-slate-400">
      {auth.currentUser?.email}
    </p>
  </div>

  <div className="flex h-9 w-9 items-center justify-center rounded-full bg-indigo-100 text-xs font-bold text-indigo-700">
    {auth.currentUser?.displayName?.charAt(0)?.toUpperCase() || "U"}
  </div>
</div>

  <button
    onClick={handleLogout}
    className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-600 transition hover:bg-red-50 hover:text-red-600"
  >
    Logout
  </button>
</div>
          </div>
        </header>

        <div className="mx-auto max-w-[1440px] px-5 py-9 sm:px-8 lg:px-10">
          <section className="mb-9 flex flex-col justify-between gap-5 sm:flex-row sm:items-end">
            <div>
              <div className="mb-3 inline-flex items-center gap-2 rounded-full border border-indigo-100 bg-indigo-50 px-3 py-1.5 text-[11px] font-semibold text-indigo-700">
                <Sparkles size={13} />
                Your AI-powered learning space
              </div>
              <h2 className="text-3xl font-bold tracking-tight text-slate-900 sm:text-[34px]">
                Welcome to KnowFlow<span className="text-indigo-600">.</span>
              </h2>
              <p className="mt-2 text-sm text-slate-500">
                Bring your knowledge together. Learn, understand and revise.
              </p>
            </div>
            <button
              onClick={createNotebook}
              className="flex items-center justify-center gap-2 rounded-xl bg-indigo-600 px-5 py-3 text-sm font-semibold text-white shadow-lg shadow-indigo-100 transition hover:-translate-y-0.5 hover:bg-indigo-700"
            >
              <Plus size={17} />
              New notebook
            </button>
          </section>

          <section className="mb-9 grid grid-cols-1 gap-4 sm:grid-cols-3">
            {[
              {
                label: "My notebooks",
                value: notebooks.length.toString(),
                detail: "Your knowledge spaces",
                icon: FolderOpen,
                color: "bg-blue-50 text-blue-600",
              },
              {
                label: "Documents",
                value: notebooks
                  .reduce((sum, notebook) => sum + notebook.files, 0)
                  .toString(),
                detail: "Across all notebooks",
                icon: FileText,
                color: "bg-violet-50 text-violet-600",
              },
              {
                label: "Learning progress",
                value: "Ready",
                detail: "Your journey starts here",
                icon: GraduationCap,
                color: "bg-emerald-50 text-emerald-600",
              },
            ].map(({ label, value, detail, icon: Icon, color }) => (
              <div
                key={label}
                className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm shadow-slate-100/60"
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-slate-500">
                    {label}
                  </span>
                  <div className={`rounded-xl p-2.5 ${color}`}>
                    <Icon size={19} />
                  </div>
                </div>
                <div className="mt-4 text-2xl font-bold tracking-tight">
                  {value}
                </div>
                <p className="mt-1 text-[11px] text-slate-400">{detail}</p>
              </div>
            ))}
          </section>

          <section className="mb-9 overflow-hidden rounded-2xl bg-gradient-to-r from-indigo-700 via-indigo-600 to-violet-600 p-6 text-white shadow-xl shadow-indigo-100 sm:p-8">
            <div className="flex flex-col justify-between gap-7 md:flex-row md:items-center">
              <div className="max-w-lg">
                <div className="mb-3 flex items-center gap-2 text-xs font-semibold text-indigo-100">
                  <Sparkles size={15} />
                  YOUR KNOWLEDGE, SUPERCHARGED
                </div>
                <h3 className="text-2xl font-bold tracking-tight sm:text-3xl">
                  Make every document count.
                </h3>
                <p className="mt-3 max-w-md text-sm leading-6 text-indigo-100">
                  Upload your study materials and build your personal AI
                  knowledge assistant.
                </p>
                <button
                  onClick={() => fileInput.current?.click()}
                  className="mt-6 inline-flex items-center gap-2 rounded-xl bg-white px-5 py-3 text-sm font-bold text-indigo-700 transition hover:bg-indigo-50"
                >
                  <Upload size={17} />
                  Upload documents
                </button>
              </div>
              <div className="hidden h-36 w-36 items-center justify-center rounded-full border border-white/20 bg-white/10 md:flex">
                <BrainCircuit size={76} strokeWidth={1.2} />
              </div>
            </div>
          </section>

          <section className="mb-9">
            <div className="mb-5 flex items-center justify-between">
              <div>
                <h3 className="text-lg font-bold tracking-tight">
                  Your notebooks
                </h3>
                <p className="mt-1 text-xs text-slate-400">
                  Your knowledge, organized in one place
                </p>
              </div>
              <button
                onClick={createNotebook}
                className="flex items-center gap-1 text-xs font-semibold text-indigo-600 hover:text-indigo-800"
              >
                Create new <ArrowRight size={14} />
              </button>
            </div>

            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
              {filteredNotebooks.map((notebook) => (
                <button
                  key={notebook.title}
                  onClick={() => {
                    setActiveNav("My notebooks");
                    setNotice(`${notebook.title} workspace selected`);
                  }}
                  className="group rounded-2xl border border-slate-200/80 bg-white p-5 text-left shadow-sm shadow-slate-100/50 transition hover:-translate-y-1 hover:border-indigo-200 hover:shadow-lg hover:shadow-indigo-50"
                >
                  <div className="flex items-start justify-between">
                    <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600">
                      <BookOpen size={21} />
                    </div>
                    <MoreHorizontal
                      size={20}
                      className="text-slate-300 transition group-hover:text-slate-500"
                    />
                  </div>
                  <h4 className="mt-5 text-sm font-bold text-slate-800">
                    {notebook.title}
                  </h4>
                  <p className="mt-1 text-xs text-slate-400">
                    {notebook.subject}
                  </p>
                  <div className="mt-6 flex items-center justify-between border-t border-slate-100 pt-4">
                    <span className="text-[11px] text-slate-500">
                      {notebook.files} documents
                    </span>
                    <span className="text-[10px] text-slate-400">
                      {notebook.updated}
                    </span>
                  </div>
                </button>
              ))}
            </div>
            {filteredNotebooks.length === 0 && (
              <p className="rounded-xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-500">
                No notebooks match your search.
              </p>
            )}
          </section>

          <section className="grid grid-cols-1 gap-5 xl:grid-cols-2">
            <div className="rounded-2xl border border-slate-200/80 bg-white p-6 shadow-sm">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-bold">Quick actions</h3>
                  <p className="mt-1 text-xs text-slate-400">
                    Choose what you want to do next
                  </p>
                </div>
                <Sparkles size={18} className="text-indigo-500" />
              </div>
              <div className="mt-5 grid grid-cols-2 gap-3">
                {[
                  { label: "Upload files", icon: Upload },
                  { label: "AI assistant", icon: MessageSquare },
                  { label: "Create study notes", icon: BookOpen },
                  { label: "Start revision", icon: BrainCircuit },
                ].map(({ label, icon: Icon }) => (
                  <button
                    key={label}
                    onClick={() => {
                      if (label === "Upload files") {
                        fileInput.current?.click();
                      } else if (label === "AI assistant") {
                        router.push("/assistant");
                      } else if (label === "Create study notes") {
                        router.push("/learning-studio");
                      } else {
                        setActiveNav(
                          label === "Start revision"
                            ? "Revision center"
                            : "Learning studio"
                        );
                        setNotice(`${label} selected`);
                      }
                    }}
                    className="flex min-h-24 flex-col items-start justify-between rounded-xl border border-slate-100 bg-slate-50/70 p-4 text-left transition hover:border-indigo-200 hover:bg-indigo-50"
                  >
                    <Icon size={20} className="text-indigo-600" />
                    <span className="text-xs font-semibold text-slate-700">
                      {label}
                    </span>
                  </button>
                ))}
              </div>
            </div>

            <div className="rounded-2xl border border-slate-200/80 bg-white p-6 shadow-sm">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-bold">Getting started</h3>
                  <p className="mt-1 text-xs text-slate-400">
                    Set up your learning workspace
                  </p>
                </div>
                <CheckCircle2 size={19} className="text-emerald-500" />
              </div>
              <div className="mt-5 space-y-5">
                {[
                  {
                    title: "Create your first notebook",
                    desc: "Organize documents by subject",
                    done: notebooks.length > 0,
                    icon: FolderOpen,
                  },
                  {
                    title: "Upload learning materials",
                    desc: "Add PDFs, documents and notes",
                    done: selectedFiles.length > 0,
                    icon: Upload,
                  },
                  {
                    title: "Explore AI learning tools",
                    desc: "Prepare notes and revision resources",
                    done: false,
                    icon: BrainCircuit,
                  },
                ].map(({ title, desc, done, icon: Icon }) => (
                  <div key={title} className="flex items-center gap-3">
                    <div
                      className={`flex h-9 w-9 items-center justify-center rounded-xl ${
                        done
                          ? "bg-emerald-50 text-emerald-600"
                          : "bg-slate-100 text-slate-500"
                      }`}
                    >
                      {done ? <CheckCircle2 size={18} /> : <Icon size={18} />}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-semibold text-slate-700">
                        {title}
                      </p>
                      <p className="mt-1 text-[11px] text-slate-400">{desc}</p>
                    </div>
                    {done && (
                      <span className="text-[10px] font-semibold text-emerald-600">
                        Done
                      </span>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </section>

          <footer className="mt-10 flex flex-col items-center justify-between gap-2 border-t border-slate-200 py-6 text-[11px] text-slate-400 sm:flex-row">
            <span>© 2026 KnowFlow AI. Your knowledge, your way.</span>
            <span className="flex items-center gap-1">
              <Sparkles size={12} /> Built for smarter learning
            </span>
          </footer>
        </div>
      </main>

      <input
        ref={fileInput}
        type="file"
        multiple
        className="hidden"
        accept=".pdf,.doc,.docx,.txt,.rtf,.odt,.md,.ppt,.pptx,.xls,.xlsx,.csv,.jpg,.jpeg,.png,.webp,.tiff,.mp3,.wav,.m4a,.mp4,.mov,.webm"
        onChange={(event) => handleFiles(event.target.files)}
      />

      {showUpload && (
        <div className="fixed bottom-5 right-5 z-50 w-[min(360px,calc(100vw-40px))] rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-sm font-bold">
              <Upload size={17} className="text-indigo-600" />
              Selected documents
            </div>
            <button
              onClick={() => setShowUpload(false)}
              className="text-slate-400 hover:text-slate-700"
              aria-label="Close selected documents"
            >
              <X size={18} />
            </button>
          </div>
          <div className="mt-3 max-h-32 space-y-2 overflow-auto">
            {selectedFiles.map((file, index) => (
              <div key={`${file}-${index}`} className="flex items-center gap-2 text-xs text-slate-600">
                <FileText size={15} className="shrink-0 text-indigo-500" />
                <span className="truncate">{file}</span>
              </div>
            ))}
          </div>
          <p className="mt-3 text-[10px] leading-4 text-slate-400">
            Files are selected locally for now. Backend upload and processing
            will be connected in a later step.
          </p>
          <button
            onClick={() => fileInput.current?.click()}
            className="mt-3 w-full rounded-lg border border-indigo-100 py-2 text-xs font-semibold text-indigo-600 hover:bg-indigo-50"
          >
            Add more files
          </button>
        </div>
      )}

      {notice && (
        <div className="fixed bottom-5 left-1/2 z-[60] flex -translate-x-1/2 items-center gap-3 rounded-xl bg-slate-900 px-4 py-3 text-xs font-medium text-white shadow-xl">
          {notice}
          <button
            onClick={() => setNotice("")}
            aria-label="Dismiss notification"
          >
            <X size={14} />
          </button>
        </div>
      )}
        </div>
  </AuthGuard>
  );
}
