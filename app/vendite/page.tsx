"use client";

import Link from "next/link";
import { Fragment, useEffect, useMemo, useState } from "react";
import * as XLSX from "xlsx";

// CONTROLLO VENDITE: quantita' ordinate di un articolo (o famiglia, es. "calamari") in un periodo.
// Visibile a tutti gli operatori collegati: i dati arrivano da /api/admin/controllo-vendite (serve l'accesso).

type Riga = {
  data: string;
  ordine: number | null;
  cliente: string;
  cod: string;
  descrizione: string;
  descrizione_ordine: string | null;
  unita: string;
  qta: number;
};

type Tot = { KG: number; CS: number; PZ: number };
type Vista = "articolo" | "cliente";

function italyISO(d: Date) {
  return d.toLocaleDateString("sv-SE", { timeZone: "Europe/Rome" });
}
function oggi() { return italyISO(new Date()); }
function giorniFa(n: number) { const d = new Date(); d.setDate(d.getDate() - n); return italyISO(d); }
function inizioSettimana() { const d = new Date(); const g = (d.getDay() + 6) % 7; d.setDate(d.getDate() - g); return italyISO(d); }
function inizioMese(scarto = 0) { const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() + scarto); return italyISO(d); }
function fineMeseScorso() { const d = new Date(); d.setDate(0); return italyISO(d); }
function inizioAnno() { const d = new Date(); return `${d.getFullYear()}-01-01`; }
// fine dei periodi: comprende anche le consegne gia' programmate nei giorni dopo oggi
function fineSettimana() { const d = new Date(); const g = (d.getDay() + 6) % 7; d.setDate(d.getDate() - g + 6); return italyISO(d); }
function fineMese() { const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() + 1); d.setDate(0); return italyISO(d); }
function fineAnno() { const d = new Date(); return `${d.getFullYear()}-12-31`; }

function fmtData(s: string) { const [y, m, d] = s.split("-"); return `${d}/${m}/${y.slice(2)}`; }
function fmtNum(n: number) { return n ? n.toLocaleString("it-IT", { maximumFractionDigits: 2 }) : "—"; }
function chiaveArticolo(r: { cod: string; descrizione: string }) { return `${r.cod}|${r.descrizione}`; }
function vuoto(): Tot { return { KG: 0, CS: 0, PZ: 0 }; }
function aggiungi(t: Tot, r: Riga) { if (r.unita === "KG" || r.unita === "CS" || r.unita === "PZ") t[r.unita] += r.qta; }

const box: React.CSSProperties = {
  background: "var(--card)", borderRadius: 14, boxShadow: "var(--shadow)",
  border: "1px solid var(--brand-100)", padding: 14,
};
const inp: React.CSSProperties = {
  padding: 10, borderRadius: 10, border: "1px solid var(--brand-100)", background: "var(--card)", fontWeight: 700,
};
const btn = (attivo = false): React.CSSProperties => ({
  padding: "8px 12px", borderRadius: 999, border: "1px solid #111", fontWeight: 900, cursor: "pointer",
  background: attivo ? "#111" : "white", color: attivo ? "white" : "#111", whiteSpace: "nowrap",
});

export default function ControlloVendite() {
  const [q, setQ] = useState("");
  const [dal, setDal] = useState(inizioMese());
  const [al, setAl] = useState(fineMese());
  const [tutte, setTutte] = useState<Riga[] | null>(null); // tutto il periodo, caricato una volta
  const [err, setErr] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [vista, setVista] = useState<Vista>("articolo");
  const [aperto, setAperto] = useState<string | null>(null); // riga aperta (articolo o cliente)

  // la parola cercata resta nell'indirizzo: tornando indietro si ritrova la ricerca
  useEffect(() => {
    const p = new URLSearchParams(window.location.search);
    const iso = (s: string | null) => !!s && /^\d{4}-\d{2}-\d{2}$/.test(s);
    let f = dal, t = al;
    if (iso(p.get("dal")) && iso(p.get("al"))) { f = p.get("dal")!; t = p.get("al")!; setDal(f); setAl(t); }
    const testo = p.get("q") ?? "";
    setQ(testo);
    cerca(f, t); // si apre gia' con la lista completa del periodo
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // carica TUTTO il periodo; la parola scritta filtra poi qui sotto mentre si scrive (senza premere Cerca)
  const cerca = async (f = dal, t = al) => {
    setErr(null);
    if (!f || !t || f > t) return setErr("Controlla le date");
    setLoading(true);
    try {
      const r = await fetch("/api/admin/controllo-vendite", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ q: "", from: f, to: t }),
      });
      const j = await r.json().catch(() => ({ ok: false, error: "Risposta non valida" }));
      if (!j.ok) throw new Error(j.error || "Errore");
      setTutte(j.righe);
      setAperto(null);
    } catch (e: any) {
      setErr(e?.message ?? "Errore");
    } finally {
      setLoading(false);
    }
  };

  const periodo = (f: string, t: string) => { setDal(f); setAl(t); cerca(f, t); };

  // filtro mentre si scrive: tutte le parole devono comparire in cliente, COD o descrizione (anche quella cambiata nell'ordine)
  const cercato = q.trim();
  const righe = useMemo(() => {
    if (!tutte) return null;
    const ps = cercato.toLowerCase().split(/\s+/).filter(Boolean);
    if (!ps.length) return tutte;
    return tutte.filter((r) => {
      const t = `${r.cliente} ${r.cod} ${r.descrizione} ${r.descrizione_ordine ?? ""}`.toLowerCase();
      return ps.every((p) => t.includes(p));
    });
  }, [tutte, cercato]);

  // periodo e parola restano nell'indirizzo (tornando indietro si ritrova tutto); cambiando parola si chiude il dettaglio
  useEffect(() => {
    setAperto(null);
    if (!tutte) return;
    const p = new URLSearchParams({ dal, al });
    if (cercato) p.set("q", cercato);
    window.history.replaceState(window.history.state, "", `${window.location.pathname}?${p}`);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cercato, tutte]);

  // ---- conti ----
  const totale = useMemo(() => { const t = vuoto(); (righe ?? []).forEach((r) => aggiungi(t, r)); return t; }, [righe]);
  const nClienti = useMemo(() => new Set((righe ?? []).map((r) => r.cliente)).size, [righe]);
  const nOrdini = useMemo(() => new Set((righe ?? []).map((r) => r.ordine)).size, [righe]);
  // unita' principale (quella con piu' quantita') per ordinare e per le barre
  const unitaPrincipale = useMemo<keyof Tot>(() => {
    const u = (["KG", "CS", "PZ"] as (keyof Tot)[]).sort((a, b) => totale[b] - totale[a]);
    return u[0];
  }, [totale]);

  const perArticolo = useMemo(() => {
    const m = new Map<string, { k: string; cod: string; descrizione: string; tot: Tot; clienti: Set<string> }>();
    for (const r of righe ?? []) {
      const k = chiaveArticolo(r);
      if (!m.has(k)) m.set(k, { k, cod: r.cod, descrizione: r.descrizione, tot: vuoto(), clienti: new Set() });
      const x = m.get(k)!; aggiungi(x.tot, r); x.clienti.add(r.cliente);
    }
    return Array.from(m.values()).sort((a, b) => b.tot[unitaPrincipale] - a.tot[unitaPrincipale] || a.cod.localeCompare(b.cod));
  }, [righe, unitaPrincipale]);

  const perCliente = useMemo(() => {
    const m = new Map<string, { cliente: string; tot: Tot; ordini: Set<number | null>; ultimo: string }>();
    for (const r of righe ?? []) {
      if (!m.has(r.cliente)) m.set(r.cliente, { cliente: r.cliente, tot: vuoto(), ordini: new Set(), ultimo: "" });
      const x = m.get(r.cliente)!; aggiungi(x.tot, r); x.ordini.add(r.ordine);
      if (r.data > x.ultimo) x.ultimo = r.data;
    }
    return Array.from(m.values()).sort((a, b) => b.tot[unitaPrincipale] - a.tot[unitaPrincipale] || a.cliente.localeCompare(b.cliente));
  }, [righe, unitaPrincipale]);


  // dettaglio di un articolo: i clienti che lo prendono
  const clientiDiArticolo = (k: string) => {
    const m = new Map<string, { cliente: string; tot: Tot; ordini: Set<number | null>; ultimo: string }>();
    for (const r of righe ?? []) {
      if (chiaveArticolo(r) !== k) continue;
      if (!m.has(r.cliente)) m.set(r.cliente, { cliente: r.cliente, tot: vuoto(), ordini: new Set(), ultimo: "" });
      const x = m.get(r.cliente)!; aggiungi(x.tot, r); x.ordini.add(r.ordine);
      if (r.data > x.ultimo) x.ultimo = r.data;
    }
    return Array.from(m.values()).sort((a, b) => b.tot[unitaPrincipale] - a.tot[unitaPrincipale] || a.cliente.localeCompare(b.cliente));
  };

  // dettaglio di un cliente: le sue righe d'ordine, dalla piu' recente
  const righeDiCliente = (c: string) =>
    (righe ?? []).filter((r) => r.cliente === c).sort((a, b) => b.data.localeCompare(a.data) || (b.ordine ?? 0) - (a.ordine ?? 0));

  const esportaExcel = () => {
    if (!righe?.length) return;
    const wb = XLSX.utils.book_new();
    const ws1 = XLSX.utils.json_to_sheet(perArticolo.map((a) => ({
      COD: a.cod, Articolo: a.descrizione, KG: a.tot.KG, CS: a.tot.CS, PZ: a.tot.PZ, Clienti: a.clienti.size,
    })));
    const ws2 = XLSX.utils.json_to_sheet(perCliente.map((c) => ({
      Cliente: c.cliente, KG: c.tot.KG, CS: c.tot.CS, PZ: c.tot.PZ, Ordini: c.ordini.size, "Ultima consegna": fmtData(c.ultimo),
    })));
    const ws3 = XLSX.utils.json_to_sheet(righe.map((r) => ({
      "Data consegna": fmtData(r.data), Ordine: r.ordine, Cliente: r.cliente, COD: r.cod,
      Articolo: r.descrizione_ordine || r.descrizione, Unità: r.unita, Quantità: r.qta,
    })));
    XLSX.utils.book_append_sheet(wb, ws1, "Per articolo");
    XLSX.utils.book_append_sheet(wb, ws2, "Per cliente");
    XLSX.utils.book_append_sheet(wb, ws3, "Tutte le righe");
    XLSX.writeFile(wb, `Controllo vendite ${cercato || "tutto"} ${dal} ${al}.xlsx`);
  };

  const tot3 = (t: Tot) => (
    <>
      <td style={{ textAlign: "right", fontWeight: 800 }}>{fmtNum(t.KG)}</td>
      <td style={{ textAlign: "right", fontWeight: 800 }}>{fmtNum(t.CS)}</td>
      <td style={{ textAlign: "right", fontWeight: 800 }}>{fmtNum(t.PZ)}</td>
    </>
  );

  return (
    <main style={{ padding: "16px 14px 40px", maxWidth: 1100, margin: "0 auto", fontFamily: "system-ui, sans-serif" }}>
      <style>{`
        .cv-table { width: 100%; border-collapse: collapse; }
        .cv-scroll { overflow: auto; max-height: calc(100dvh - var(--topnav-h, 0px) - 16px); }
        .cv-table > thead th { position: sticky; top: 0; z-index: 3; white-space: nowrap; }
        .cv-sub th { position: sticky; top: 33px; z-index: 2; }
        .cv-table th { text-align: left; background: #111; color: white; padding: 8px 10px; font-size: 12px; }
        .cv-table td { padding: 8px 10px; border-bottom: 1px solid #eee; font-size: 13px; }
        .cv-table tr:nth-child(even) td { background: #fafafa; }
        .cv-click { cursor: pointer; }
        .cv-click:hover td { background: var(--brand-50) !important; }
        .cv-open td { background: var(--brand-100) !important; }
        .cv-det > td { background: #f8fafc !important; padding: 6px 10px 12px 28px; border-bottom: 2px solid var(--brand-300); }
        .cv-sub { width: 100%; border-collapse: collapse; }
        .cv-sub th { text-align: left; background: var(--brand-600); color: white; padding: 6px 8px; font-size: 11px; }
        .cv-sub td { padding: 6px 8px; border-bottom: 1px solid #e5e7eb; font-size: 12px; background: white; }
        .cv-kpi { display: grid; grid-template-columns: repeat(auto-fit, minmax(120px, 1fr)); gap: 10px; }
        .cv-kpi div { background: var(--brand-50); border: 1px solid var(--brand-100); border-radius: 12px; padding: 10px 12px; }
        .cv-kpi b { display: block; font-size: 22px; }
        .cv-kpi span { font-size: 12px; color: var(--muted); font-weight: 700; }
      `}</style>

      <h1 style={{ fontSize: 24, fontWeight: 900, margin: "4px 0 2px" }}>Controllo vendite</h1>
      <p style={{ margin: "0 0 12px", color: "var(--muted)", fontWeight: 600 }}>
        Quantità ordinate (non importi), per <b>data di consegna</b>. Lascia vuoto per vedere tutto, oppure scrivi un cliente, un articolo o una parola, per esempio <i>remo</i>, <i>calamari</i> o <i>remo calamari</i>.
      </p>

      <div style={{ ...box, display: "grid", gap: 10 }}>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
          <input
            value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => { if (e.key === "Escape") setQ(""); }}
            placeholder="Tutto (oppure scrivi: cliente, calamari, COD...)" style={{ ...inp, flex: 1, minWidth: 220, fontSize: 16 }}
            autoFocus
          />
          {q && (
            <button type="button" onClick={() => setQ("")} title="Cancella la parola e torna a tutti gli articoli"
              style={{ ...btn(), padding: "8px 12px" }}>✕</button>
          )}
          <label style={{ fontWeight: 900 }}>Dal <input type="date" value={dal} onChange={(e) => setDal(e.target.value)} style={inp} /></label>
          <label style={{ fontWeight: 900 }}>Al <input type="date" value={al} onChange={(e) => setAl(e.target.value)} style={inp} /></label>
          <button type="button" onClick={() => cerca()} style={{ ...btn(true), padding: "10px 18px" }}>Cerca</button>
        </div>
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
          <button type="button" style={btn()} onClick={() => periodo(inizioSettimana(), fineSettimana())}>Questa settimana</button>
          <button type="button" style={btn()} onClick={() => periodo(inizioMese(), fineMese())}>Questo mese</button>
          <button type="button" style={btn()} onClick={() => periodo(inizioMese(-1), fineMeseScorso())}>Mese scorso</button>
          <button type="button" style={btn()} onClick={() => periodo(giorniFa(90), fineMese())}>Ultimi 3 mesi</button>
          <button type="button" style={btn()} onClick={() => periodo(inizioAnno(), fineAnno())}>Quest&apos;anno</button>
        </div>
      </div>

      {err && <div style={{ marginTop: 12, color: "#b91c1c", fontWeight: 800 }}>{err}</div>}
      {loading && <div style={{ marginTop: 12, fontWeight: 800 }}>Cerco...</div>}

      {righe && !loading && (
        <>
          <div style={{ marginTop: 16, fontWeight: 900 }}>
            {cercato ? `“${cercato}”` : "Tutti gli articoli"} · consegne dal {fmtData(dal)} al {fmtData(al)}
          </div>

          {righe.length === 0 ? (
            <div style={{ ...box, marginTop: 10 }}>Nessun ordine trovato per questa ricerca nel periodo.</div>
          ) : (
            <>
              <div className="cv-kpi" style={{ marginTop: 10 }}>
                <div><span>KG</span><b>{fmtNum(totale.KG)}</b></div>
                <div><span>Casse (CS)</span><b>{fmtNum(totale.CS)}</b></div>
                <div><span>Pezzi (PZ)</span><b>{fmtNum(totale.PZ)}</b></div>
                <div><span>Clienti</span><b>{nClienti}</b></div>
                <div><span>Ordini</span><b>{nOrdini}</b></div>
              </div>

              <div style={{ display: "flex", gap: 6, flexWrap: "wrap", margin: "16px 0 10px", alignItems: "center" }}>
                <button type="button" style={btn(vista === "articolo")} onClick={() => { setVista("articolo"); setAperto(null); }}>Per articolo</button>
                <button type="button" style={btn(vista === "cliente")} onClick={() => { setVista("cliente"); setAperto(null); }}>Per cliente</button>
                <span style={{ flex: 1 }} />
                <button type="button" style={btn()} onClick={esportaExcel}>⬇ Excel</button>
              </div>

              {/* le righe scorrono qui dentro; le intestazioni (COD, Articolo, KG, CS, PZ...) restano ferme in alto */}
              <div className="cv-scroll" style={{ ...box, padding: 0 }}>
                {vista === "articolo" && (
                  <table className="cv-table">
                    <thead><tr><th>COD</th><th>Articolo</th><th style={{ textAlign: "right" }}>KG</th><th style={{ textAlign: "right" }}>CS</th><th style={{ textAlign: "right" }}>PZ</th><th style={{ textAlign: "right" }}>Clienti</th></tr></thead>
                    <tbody>
                      {perArticolo.map((a) => (
                        <Fragment key={a.k}>
                          <tr className={`cv-click${aperto === a.k ? " cv-open" : ""}`} onClick={() => setAperto(aperto === a.k ? null : a.k)}>
                            <td style={{ fontWeight: 900, whiteSpace: "nowrap" }}>{aperto === a.k ? "▾" : "▸"} {a.cod}</td>
                            <td>{a.descrizione}</td>
                            {tot3(a.tot)}
                            <td style={{ textAlign: "right" }}>{a.clienti.size}</td>
                          </tr>
                          {aperto === a.k && (
                            <tr className="cv-det"><td colSpan={6}>
                              <table className="cv-sub">
                                <thead><tr><th>Cliente</th><th style={{ textAlign: "right" }}>KG</th><th style={{ textAlign: "right" }}>CS</th><th style={{ textAlign: "right" }}>PZ</th><th style={{ textAlign: "right" }}>Ordini</th><th>Ultima consegna</th></tr></thead>
                                <tbody>
                                  {clientiDiArticolo(a.k).map((c) => (
                                    <tr key={c.cliente}>
                                      <td style={{ fontWeight: 800 }}>{c.cliente}</td>
                                      {tot3(c.tot)}
                                      <td style={{ textAlign: "right" }}>{c.ordini.size}</td>
                                      <td style={{ whiteSpace: "nowrap" }}>{fmtData(c.ultimo)}</td>
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            </td></tr>
                          )}
                        </Fragment>
                      ))}
                    </tbody>
                  </table>
                )}

                {vista === "cliente" && (
                  <table className="cv-table">
                    <thead><tr><th>Cliente</th><th style={{ textAlign: "right" }}>KG</th><th style={{ textAlign: "right" }}>CS</th><th style={{ textAlign: "right" }}>PZ</th><th style={{ textAlign: "right" }}>Ordini</th><th>Ultima consegna</th></tr></thead>
                    <tbody>
                      {perCliente.map((c) => (
                        <Fragment key={c.cliente}>
                          <tr className={`cv-click${aperto === c.cliente ? " cv-open" : ""}`} onClick={() => setAperto(aperto === c.cliente ? null : c.cliente)}>
                            <td style={{ fontWeight: 800 }}>{aperto === c.cliente ? "▾" : "▸"} {c.cliente}</td>
                            {tot3(c.tot)}
                            <td style={{ textAlign: "right" }}>{c.ordini.size}</td>
                            <td style={{ whiteSpace: "nowrap" }}>{fmtData(c.ultimo)}</td>
                          </tr>
                          {aperto === c.cliente && (
                            <tr className="cv-det"><td colSpan={6}>
                              <table className="cv-sub">
                                <thead><tr><th>Consegna</th><th>Ordine</th><th>COD</th><th>Articolo</th><th style={{ textAlign: "right" }}>KG</th><th style={{ textAlign: "right" }}>CS</th><th style={{ textAlign: "right" }}>PZ</th></tr></thead>
                                <tbody>
                                  {righeDiCliente(c.cliente).map((r, i) => {
                                    const t = vuoto(); aggiungi(t, r);
                                    return (
                                      <tr key={i}>
                                        <td style={{ whiteSpace: "nowrap", fontWeight: 700 }}>{fmtData(r.data)}</td>
                                        <td>{r.ordine ? <Link href={`/orders/${r.ordine}`} onClick={(e) => e.stopPropagation()} style={{ fontWeight: 800 }}>#{r.ordine}</Link> : "—"}</td>
                                        <td style={{ fontWeight: 800, whiteSpace: "nowrap" }}>{r.cod}</td>
                                        <td>{r.descrizione_ordine || r.descrizione}</td>
                                        {tot3(t)}
                                      </tr>
                                    );
                                  })}
                                </tbody>
                              </table>
                            </td></tr>
                          )}
                        </Fragment>
                      ))}
                    </tbody>
                  </table>
                )}

              </div>
            </>
          )}
        </>
      )}
    </main>
  );
}
