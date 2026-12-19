import { Link } from '@tanstack/react-router';
import {
  ArrowLeft,
  Cookie,
  FileText,
  Printer,
  Scale,
  Search,
  ShieldCheck,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import {
  LEGAL_METADATA,
  type LegalChapter,
  type LegalTabKey,
  legalDocumentsData,
} from './legalDocumentsData';

interface LegalCenterPageProps {
  defaultTab?: LegalTabKey;
}

const TAB_CONFIG: Array<{ key: LegalTabKey; label: string; icon: typeof FileText }> = [
  { key: 'terms', label: 'Términos y Condiciones', icon: FileText },
  { key: 'privacy', label: 'Tratamiento de Datos', icon: ShieldCheck },
  { key: 'cookies', label: 'Cookies', icon: Cookie },
  { key: 'consumer', label: 'Estatuto del Consumidor', icon: Scale },
];

export function LegalCenterPage({ defaultTab = 'terms' }: LegalCenterPageProps) {
  const [activeTab, setActiveTab] = useState<LegalTabKey>(defaultTab);
  const [searchQuery, setSearchQuery] = useState('');
  const [activeChapterId, setActiveChapterId] = useState<string>('');

  useEffect(() => {
    setActiveTab(defaultTab);
  }, [defaultTab]);

  const activeDoc = legalDocumentsData[activeTab];

  // Filtrado de capítulos y cláusulas
  const filteredChapters = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();
    if (!q) return activeDoc.chapters;

    return activeDoc.chapters
      .map((chapter) => {
        const matchesChapterMeta =
          chapter.title.toLowerCase().includes(q) ||
          chapter.num.toLowerCase().includes(q) ||
          chapter.summary.toLowerCase().includes(q);

        const matchingSubclauses = chapter.subclauses.filter(
          (sub) =>
            sub.title.toLowerCase().includes(q) ||
            sub.code.toLowerCase().includes(q) ||
            sub.text.toLowerCase().includes(q),
        );

        if (matchesChapterMeta) {
          return chapter;
        }

        if (matchingSubclauses.length > 0) {
          return {
            ...chapter,
            subclauses: matchingSubclauses,
          };
        }

        return null;
      })
      .filter((ch): ch is LegalChapter => ch !== null);
  }, [activeDoc, searchQuery]);

  const handlePrint = () => {
    window.print();
  };

  const handleTabChange = (key: LegalTabKey) => {
    setActiveTab(key);
    setSearchQuery('');
    setActiveChapterId('');
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  return (
    <div className="bg-surface-muted/40 text-foreground min-h-screen antialiased transition-colors duration-200">
      {/* ── Barra Superior Delicada de Marca (Print Hidden) ── */}
      <div className="no-print pointer-events-none fixed top-0 right-0 left-0 z-50 h-[2.5px]">
        <div className="bg-brand h-full w-full" />
      </div>

      {/* ── Cabecera Exclusiva para Impresión (@media print) ── */}
      <div className="hidden print:mb-6 print:block print:border-b print:border-black print:pb-4">
        <p className="text-xl font-bold">
          zentric. — Documentación Legal y Contractual Oficial
        </p>
        <p className="text-xs text-zinc-600">
          {LEGAL_METADATA.legalEntity} · {LEGAL_METADATA.nit} ·{' '}
          {LEGAL_METADATA.commercialRegistry}
        </p>
        <p className="text-xs text-zinc-500">
          Versión {LEGAL_METADATA.contractVersion} · {LEGAL_METADATA.jurisdiction} · Ley
          527 de 1999, Ley 1480 de 2011 y Ley 1581 de 2012
        </p>
      </div>

      {/* ── Sub-Header de Navegación del Centro Legal ── */}
      <header className="border-border/80 bg-surface/95 no-print sticky top-0 z-40 border-b backdrop-blur-md transition-colors">
        <div className="mx-auto flex h-14 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
          <div className="flex shrink-0 items-center gap-3">
            <Link
              to="/buyer"
              className="text-foreground flex items-center gap-1 text-lg font-bold tracking-tight"
              aria-label="Zentric Marketplace"
            >
              <span>zentric</span>
              <span className="text-brand font-black">.</span>
            </Link>
            <span className="bg-border hidden h-4 w-px md:inline-block" />
            <span className="text-foreground-muted hidden text-xs font-semibold md:inline-block">
              Centro Legal y Normativo
            </span>
          </div>

          {/* Selector de pestañas de navegación */}
          <nav
            className="no-scrollbar flex items-center gap-1 overflow-x-auto py-1"
            aria-label="Documentos legales"
          >
            {TAB_CONFIG.map(({ key, label }) => {
              const isActive = activeTab === key;
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => handleTabChange(key)}
                  className={`rounded-md px-3 py-1.5 text-xs whitespace-nowrap transition-colors ${
                    isActive
                      ? 'bg-surface-muted text-brand font-semibold shadow-xs'
                      : 'text-foreground-muted hover:bg-surface-muted/60 font-medium'
                  }`}
                >
                  {label}
                </button>
              );
            })}
          </nav>

          {/* Acciones: Imprimir y Volver */}
          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={handlePrint}
              className="border-border hover:bg-surface-muted text-foreground inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors"
              title="Imprimir PDF"
            >
              <Printer className="text-foreground-muted size-3.5" />
              <span className="hidden md:inline">Imprimir PDF</span>
            </button>

            <Link
              to="/buyer"
              className="text-brand focus-visible:ring-brand/30 inline-flex items-center gap-1 rounded-sm pl-1 text-xs font-semibold hover:underline focus-visible:ring-2 focus-visible:outline-none"
            >
              <ArrowLeft className="size-3" />
              <span>Volver</span>
            </Link>
          </div>
        </div>
      </header>

      {/* ── Contenedor Principal: Layout Lateral Sticky + Documento ── */}
      <main className="mx-auto flex w-full max-w-7xl flex-col gap-6 px-4 py-6 sm:px-6 sm:py-8 lg:flex-row lg:gap-8 lg:px-8 print:w-full print:max-w-full print:p-0">
        {/* Barra Lateral: Buscador + Índice TOC + Metadatos */}
        <aside className="no-print w-full shrink-0 space-y-4 lg:sticky lg:top-20 lg:w-72 lg:self-start">
          {/* Buscador reactivo */}
          <div className="relative">
            <Search
              className="text-foreground-subtle pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2"
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              aria-label="Buscar capítulo o término legal"
              placeholder="Buscar capítulo o término…"
              className="border-border bg-surface text-foreground placeholder:text-foreground-subtle focus-visible:border-brand focus-visible:ring-brand/25 w-full rounded-lg border py-2 pr-3 pl-9 text-xs transition-colors focus-visible:ring-2 focus-visible:outline-none"
            />
          </div>

          {/* Índice de Capítulos (Sticky TOC) */}
          <div className="border-border/80 bg-surface rounded-xl border p-3.5 shadow-2xs">
            <div className="border-border mb-2 flex items-center justify-between border-b pb-2">
              <span className="text-foreground-muted text-xs font-semibold tracking-wider uppercase">
                Capítulos del contrato
              </span>
              <span
                data-testid="active-doc-badge"
                className="bg-surface-muted text-foreground-muted rounded px-1.5 py-0.5 text-xs font-semibold tabular-nums"
              >
                {activeDoc.badge}
              </span>
            </div>

            <nav
              className="no-scrollbar max-h-[calc(100vh-220px)] space-y-1 overflow-y-auto pr-1 text-xs"
              aria-label="Índice de capítulos"
            >
              {filteredChapters.map((chapter) => {
                const isSelected = activeChapterId === chapter.id;
                return (
                  <a
                    key={chapter.id}
                    href={`#${chapter.id}`}
                    onClick={() => setActiveChapterId(chapter.id)}
                    className={`flex items-center justify-between rounded-lg px-2.5 py-1.5 transition-all ${
                      isSelected
                        ? 'bg-surface-muted text-foreground font-semibold'
                        : 'text-foreground-muted hover:text-foreground hover:bg-surface-muted/60'
                    }`}
                  >
                    <span className="truncate pr-2">{chapter.title}</span>
                    <span className="shrink-0 font-mono text-xs opacity-60">
                      {chapter.num.replace('Capítulo ', 'C.')}
                    </span>
                  </a>
                );
              })}
            </nav>
          </div>

          {/* Ficha Técnica de Auditoría Normativa */}
          <div className="border-border/80 bg-surface/60 text-foreground-muted space-y-1.5 rounded-xl border p-3.5 text-xs">
            <div className="flex items-center justify-between">
              <span>Versión contractual:</span>
              <span className="text-foreground font-mono font-semibold">
                {LEGAL_METADATA.contractVersion}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span>Última revisión:</span>
              <span className="text-foreground font-medium">
                {LEGAL_METADATA.lastRevision}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span>Jurisdicción:</span>
              <span className="text-foreground font-medium">
                {LEGAL_METADATA.jurisdiction}
              </span>
            </div>
          </div>
        </aside>

        {/* Contenido Central del Documento Legal */}
        <section className="min-w-0 flex-1 space-y-6">
          <header className="border-border/80 border-b pb-4">
            <h1 className="text-foreground text-2xl font-bold tracking-tight sm:text-3xl">
              {activeDoc.title}
            </h1>
            <p className="text-foreground-muted mt-1 text-xs leading-relaxed sm:text-sm">
              {activeDoc.desc}
            </p>
          </header>

          {/* Lista de Capítulos Renderizados */}
          <div className="space-y-8">
            {filteredChapters.length === 0 ? (
              <div className="border-border space-y-2 rounded-xl border border-dashed p-8 text-center">
                <Search className="text-foreground-subtle mx-auto size-8" />
                <h3 className="text-foreground text-sm font-semibold">
                  No se encontraron cláusulas o capítulos
                </h3>
                <p className="text-foreground-muted text-xs">
                  No hay coincidencias para &quot;{searchQuery}&quot; en {activeDoc.title}
                  . Prueba con otro término.
                </p>
              </div>
            ) : (
              filteredChapters.map((chapter, index) => (
                <article
                  key={chapter.id}
                  id={chapter.id}
                  className={`scroll-mt-20 space-y-4 print:break-inside-avoid print:border-t print:border-zinc-300 print:pt-4 ${
                    index > 0 ? 'border-border/80 border-t pt-8' : ''
                  }`}
                >
                  {/* Encabezado del Capítulo */}
                  <div className="space-y-1.5">
                    <div className="flex items-center gap-2">
                      <span className="bg-surface-muted text-foreground-muted rounded px-2 py-0.5 font-mono text-xs font-bold">
                        {chapter.num}
                      </span>
                      <h2 className="text-foreground text-base font-bold tracking-tight sm:text-lg">
                        {chapter.title}
                      </h2>
                    </div>

                    {/* Resumen Normativo en Lenguaje Claro (Plain Language Callout) */}
                    <div className="border-border bg-surface-muted/50 space-y-1 rounded-r-md border-l-2 p-3 print:border-zinc-500 print:bg-zinc-100">
                      <span className="text-foreground text-xs font-semibold">
                        Resumen normativo del capítulo:
                      </span>
                      <p className="text-foreground-muted text-xs leading-relaxed font-normal sm:text-sm">
                        {chapter.summary}
                      </p>
                    </div>
                  </div>

                  {/* Sub-Cláusulas Legales Detalladas */}
                  <div className="space-y-4 pl-1 sm:pl-3">
                    {chapter.subclauses.map((sub) => (
                      <div
                        key={sub.code}
                        className="space-y-1.5 text-sm leading-relaxed sm:text-[15px]"
                      >
                        <h3 className="text-foreground flex items-baseline gap-2 text-sm font-bold sm:text-base">
                          <span className="text-brand text-xs font-bold tabular-nums">
                            {sub.code}.
                          </span>
                          <span>{sub.title}</span>
                        </h3>
                        <div
                          className="text-foreground-muted border-border border-l-2 pl-4 text-xs leading-relaxed font-normal sm:text-sm"
                          // biome-ignore lint/security/noDangerouslySetInnerHtml: trusted, static legal copy authored in this repo (only <strong> tags)
                          dangerouslySetInnerHTML={{ __html: sub.text }}
                        />
                      </div>
                    ))}
                  </div>
                </article>
              ))
            )}
          </div>
        </section>
      </main>

      {/* ── Pie Legal Institucional (Print Hidden) ── */}
      <footer className="border-border/80 bg-surface text-foreground-muted no-print mt-auto border-t px-4 py-5 text-xs transition-colors">
        <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-3 sm:flex-row">
          <div className="flex items-center gap-2">
            <span className="text-foreground font-medium">
              {LEGAL_METADATA.legalEntity} · {LEGAL_METADATA.nit} ·{' '}
              {LEGAL_METADATA.commercialRegistry}
            </span>
          </div>
          <div>
            <span>
              Regulado por la legislación comercial colombiana (Ley 527 de 1999, Ley 1480
              de 2011 y Ley 1581 de 2012)
            </span>
          </div>
        </div>
      </footer>
    </div>
  );
}
