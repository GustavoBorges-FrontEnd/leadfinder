import { Logo } from "@/components/brand/logo";

/**
 * Painel ilustrativo das telas de autenticação: uma malha de mapa com um radar varrendo a região.
 * É apenas decorativo — não exibe dados de empresas.
 */
export function RadarPanel() {
  return (
    <div className="relative hidden overflow-hidden bg-navy-950 lg:flex lg:flex-col lg:justify-between lg:p-12">
      <div className="absolute inset-0 bg-map-grid" />
      <div className="absolute -right-40 top-1/2 size-[640px] -translate-y-1/2 rounded-full bg-[radial-gradient(circle,rgba(37,99,235,0.35),transparent_65%)]" />

      {/* Radar */}
      <div className="pointer-events-none absolute right-[-120px] top-1/2 size-[520px] -translate-y-1/2" aria-hidden>
        {[1, 0.75, 0.5, 0.25].map((s) => (
          <div
            key={s}
            className="absolute inset-0 m-auto rounded-full border border-white/10"
            style={{ width: `${s * 100}%`, height: `${s * 100}%` }}
          />
        ))}
        <div className="absolute inset-0 animate-[spin_7s_linear_infinite] rounded-full bg-[conic-gradient(from_0deg,rgba(34,211,238,0.28),transparent_22%)]" />
        {[
          { top: "28%", left: "38%", d: "0s" },
          { top: "58%", left: "22%", d: "0.9s" },
          { top: "66%", left: "61%", d: "1.7s" },
          { top: "40%", left: "70%", d: "2.3s" },
        ].map((p, i) => (
          <span key={i} className="absolute" style={{ top: p.top, left: p.left }}>
            <span className="absolute -inset-1.5 rounded-full bg-cyan-400/60 animate-ping-slow" style={{ animationDelay: p.d }} />
            <span className="relative block size-2.5 rounded-full bg-cyan-300 ring-4 ring-cyan-300/20" />
          </span>
        ))}
      </div>

      <div className="relative z-10">
        <Logo inverted />
      </div>

      <div className="relative z-10 max-w-md space-y-5">
        <p className="text-xs font-semibold uppercase tracking-[0.2em] text-cyan-300">Prospecção por região</p>
        <h2 className="text-4xl font-bold leading-[1.1] text-white">
          Encontre empresas do seu nicho, no bairro que você escolher.
        </h2>
        <p className="text-base leading-relaxed text-slate-300">
          Pesquise por segmento e localização, organize os leads em um CRM simples, exporte para Excel e
          faça contatos com controle de consentimento.
        </p>
      </div>

      <p className="relative z-10 text-xs text-slate-500">© {new Date().getFullYear()} LeadFinder</p>
    </div>
  );
}
