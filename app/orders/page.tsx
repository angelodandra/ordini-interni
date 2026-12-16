"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { supabase } from "@/lib/supabaseBrowser";

type OrderRow = {
  id: number;
  order_date: string;
  customers: { name: string } | null;
  status: string | null;
  notes?: string | null;

  is_recurring?: boolean | null;
  recurring_order_id?: number | null;
};

type SortKey = "id" | "cliente" | "order_date";

function SortTh({
  label, short, k, sortKey, sortDir, onSort,
}: {
  label: string; short?: string; k: SortKey; sortKey: SortKey; sortDir: "asc" | "desc"; onSort: (k: SortKey) => void;
}) {
  const active = k === sortKey;
  return (
    <th onClick={() => onSort(k)} title="Clicca per ordinare">
      {short ? (
        <>
          <span className="lbl-long">{label}</span>
          <span className="lbl-short">{short}</span>
        </>
      ) : label}{" "}
      <span style={{ opacity: active ? 1 : 0.35 }}>{active ? (sortDir === "asc" ? "▲" : "▼") : "↕"}</span>
    </th>
  );
}

function italyISO(d: Date) {
  return d.toLocaleDateString("sv-SE", { timeZone: "Europe/Rome" });
}

function todayISO() {
  return italyISO(new Date());
}

function tomorrowISO() {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  return italyISO(d);
}

function dayAfterTomorrowISO() {
  const d = new Date();
  d.setDate(d.getDate() + 2);
  return italyISO(d);
}

function formatDateNice(dateStr: string) {
  const d = new Date(dateStr);
  const giorni = ["Domenica", "Lunedì", "Martedì", "Mercoledì", "Giovedì", "Venerdì", "Sabato"];
  const dayName = giorni[d.getDay()];
  const dd = String(d.getDate()).padStart(2, "0");
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  return `${dayName} ${dd}-${mm}`;
}

export default function OrdersPage() {
  const router = useRouter();
  const [fromDate, setFromDate] = useState<string>(todayISO());
  const [toDate, setToDate] = useState<string>(todayISO());
  const [rows, setRows] = useState<OrderRow[]>([]);
  const [err, setErr] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [myRole, setMyRole] = useState<string>("viewer");
  const [q, setQ] = useState<string>("");
  const [sortKey, setSortKey] = useState<SortKey>("order_date");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("asc");

  const toggleSort = (k: SortKey) => {
    if (k === sortKey) setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    else {
      setSortKey(k);
      setSortDir("asc");
    }
  };

  const subtitle = useMemo(() => {
    if (!fromDate || !toDate) return "";
    if (fromDate === toDate) return formatDateNice(fromDate);
    return `${fromDate} → ${toDate}`;
  }, [fromDate, toDate]);


  // Ricerca attiva = date diverse da "oggi": la data AL resta evidenziata, cosi' chi torna sulla lista lo vede.
  const ricercaAttiva = !!fromDate && !!toDate && !(fromDate === todayISO() && toDate === todayISO());

  const filteredRows = useMemo(() => {
    const needle = q.trim().toLowerCase();
    if (!needle) return rows;
    return rows.filter((o) => ((o.customers?.name ?? "").toString().toLowerCase()).includes(needle));
  }, [rows, q]);

  const sortedRows = useMemo(() => {
    const m = sortDir === "asc" ? 1 : -1;
    return [...filteredRows].sort((a, b) => {
      let c = 0;
      if (sortKey === "id") c = a.id - b.id;
      else if (sortKey === "cliente")
        c = (a.customers?.name ?? "").localeCompare(b.customers?.name ?? "", "it", { sensitivity: "base" });
      else c = a.order_date.localeCompare(b.order_date);
      if (c === 0) c = a.id - b.id;
      return c * m;
    });
  }, [filteredRows, sortKey, sortDir]);

    const loadMyRole = async () => {
    const { data } = await supabase.auth.getUser();
    const uid = data?.user?.id;
    if (!uid) return setMyRole("viewer");
    const { data: p } = await supabase.from("profiles").select("role").eq("id", uid).maybeSingle();
    setMyRole((p?.role ?? "viewer").toString());
  };

const load = async (fd?: string, td?: string) => {
    const f = fd ?? fromDate;
    const t = td ?? toDate;

    setErr(null);
    setLoading(true);
    setRows([]);

    if (!f || !t) {
      setLoading(false);
      return setErr("Seleziona DAL e AL");
    }
    if (f > t) {
      setLoading(false);
      return setErr("Intervallo non valido");
    }

    const { data, error } = await supabase
      .from("orders")
      .select("id,order_date,status,notes,recurring_order_id,is_recurring,customers(name),order_items(id,qty_units)")
      .gte("order_date", f)
      .lte("order_date", t)
      .order("order_date", { ascending: true })
      .order("id", { ascending: true })
      .limit(2000);

    if (error) {
      setLoading(false);
      return setErr(error.message);
    }

    // escludi ordini vuoti
    const cleaned = (data ?? [])
      .map((o: any) => ({
        id: o.id,
        order_date: o.order_date,
        status: o.status,
        notes: o.notes,
        customers: o.customers,
        is_recurring: o.is_recurring,
        recurring_order_id: o.recurring_order_id,
        _count: (o.order_items ?? []).filter((x: any) => Number(x.qty_units ?? 0) > 0).length,
      }))
      .filter((o: any) => o._count > 0)
      .map(({ _count, ...rest }: any) => rest);

    setRows(cleaned as any);
    setLoading(false);
  };

  const deleteOrder = async (id: number) => {
    if (!confirm("Eliminare definitivamente questo ordine?")) return;

    const { error: e1 } = await supabase
      .from("order_items")
      .delete()
      .eq("order_id", id);

    if (e1) return alert(e1.message);

    const { error: e2 } = await supabase
      .from("orders")
      .delete()
      .eq("id", id);

    if (e2) return alert(e2.message);

    await load();
  };

  // Ricerca ricordata: nell'indirizzo (?dal=&al=&q=) cosi' il tasto Indietro la ritrova,
  // e nella scheda del browser (sessionStorage) per quando si torna da "Fine" o dal menu.
  const salvaRicerca = (f: string, t: string, filtro: string) => {
    try {
      const p = new URLSearchParams();
      p.set("dal", f); p.set("al", t);
      if (filtro.trim()) p.set("q", filtro.trim());
      window.history.replaceState(window.history.state, "", `${window.location.pathname}?${p.toString()}`);
      sessionStorage.setItem("ordini_ricerca", JSON.stringify({ dal: f, al: t, q: filtro }));
    } catch {}
  };

  const [ripristinata, setRipristinata] = useState(false);
  useEffect(() => {
    if (ripristinata && fromDate && toDate) salvaRicerca(fromDate, toDate, q);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fromDate, toDate, q, ripristinata]);

  useEffect(() => {
    let f = fromDate, t = toDate, filtro = "";
    try {
      const p = new URLSearchParams(window.location.search);
      const isoOk = (s: string | null) => !!s && /^\d{4}-\d{2}-\d{2}$/.test(s);
      if (isoOk(p.get("dal")) && isoOk(p.get("al"))) {
        f = p.get("dal")!; t = p.get("al")!; filtro = p.get("q") ?? "";
      } else {
        const s = JSON.parse(sessionStorage.getItem("ordini_ricerca") ?? "null");
        if (s && isoOk(s.dal) && isoOk(s.al)) { f = s.dal; t = s.al; filtro = s.q ?? ""; }
      }
    } catch {}
    setFromDate(f); setToDate(t); setQ(filtro);
    setRipristinata(true);
    load(f, t);
    loadMyRole();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const setToday = async () => {
    const t = todayISO();
    setFromDate(t);
    setToDate(t);
    await load(t, t);
  };

  const setTomorrow = async () => {
    const t = tomorrowISO();
    setFromDate(t);
    setToDate(t);
    await load(t, t);
  };


  const materializeRecurring = async (dateISO: string) => {
    try {
      const r = await fetch("/api/admin/materialize-recurring", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ order_date: dateISO }),
      });

      const j = await r.json();
      if (!j.ok) throw new Error(j.error || "Errore");

      alert(`Ricorrenti creati: ${j.created} | Saltati: ${j.skipped}`);
      await load();
    } catch (e: any) {
      alert(e?.message ?? "Errore");
    }
  };

  return (
    <main style={{ padding: 20, fontFamily: "system-ui, sans-serif" }}>



      <style>{`
        .btn-ric{ cursor:pointer; transition:opacity 120ms ease; }
        .btn-ric:hover{ opacity:0.85; }
        .order-note{ margin-top:4px; font-size:13px; font-weight:600; color:#444; white-space:pre-wrap; overflow-wrap:anywhere; }
        .orders-table-wrap{ margin-top:14px; border-radius:14px; border:1px solid var(--brand-100); background:var(--card); box-shadow:var(--shadow); overflow:auto; max-height:calc(100dvh - var(--topnav-h, 0px) - 16px); }
        .orders-table{ width:100%; border-collapse:collapse; }
        .orders-table th{ position:sticky; top:0; z-index:2; text-align:left; padding:10px 12px; background:#111; color:#fff; font-weight:900; font-size:14px; cursor:pointer; user-select:none; white-space:nowrap; }
        .orders-table th:hover{ background:#333; }
        .orders-table td{ vertical-align:top; padding:10px 12px; border-top:1px solid #eee; font-weight:800; font-size:15px; }
        .orders-table tbody tr{ cursor:pointer; }
        .orders-table tbody tr:nth-child(even){ background:#fafafa; }
        .orders-table tbody tr:hover{ background:#eef4ff; }
        .orders-table td.num{ width:1%; white-space:nowrap; font-variant-numeric:tabular-nums; }
        .orders-table td.dt{ width:1%; white-space:nowrap; opacity:0.8; }
        .orders-table .tnote{ margin-top:2px; font-size:11.5px; font-weight:600; color:#666; white-space:pre-wrap; overflow-wrap:anywhere; line-height:1.3; }
        .orders-table th.act{ cursor:default; width:1%; }
        .orders-table th.act:hover{ background:#111; }
        .orders-table td.act{ width:1%; white-space:nowrap; text-align:right; }
        .orders-table .del{ padding:4px 8px; border-radius:10px; border:1px solid #d11; background:#fff; color:#d11; font-weight:900; font-size:12px; line-height:1; cursor:pointer; font-family:inherit; }
        .orders-table .del:hover{ background:#fff0f0; }
        .orders-table .ric{ margin-left:8px; padding:2px 8px; border-radius:999px; background:#111; color:#fff; font-size:11px; white-space:nowrap; }
        .orders-table .lbl-short{ display:none; }
        @media (max-width: 600px){
          .orders-table th, .orders-table td{ padding:9px 4px; font-size:13px; }
          .orders-table .lbl-long{ display:none; }
          .orders-table .lbl-short{ display:inline; }
          .orders-table td.dt{ white-space:normal; width:auto; min-width:64px; }
          .orders-table .del{ padding:4px 5px; font-size:11px; }
        }
      `}</style>
<div style={{ marginBottom: 12, display: "flex", gap: 10, flexWrap: "wrap" }}>

  <button className="btn-ric"
    type="button"
    onClick={() => {
      materializeRecurring(tomorrowISO());
    }}
    style={{ padding: "10px 14px", borderRadius: 12, border: "1px solid #111", background: "#fff", fontWeight: 900  }}
  >
    Genera ricorrenti DOMANI
  </button>

  <button className="btn-ric"
    type="button"
    onClick={() => {
      materializeRecurring(dayAfterTomorrowISO());
    }}
    style={{ padding: "10px 14px", borderRadius: 12, border: "1px solid #111", background: "#fff", fontWeight: 900 }}
  >
    Genera ricorrenti DOPODOMANI
  </button>

  
  <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
    <span style={{ fontWeight: 900 }}>Genera ricorrenti per data:</span>
    <input
      type="date"
      id="recurring-date"
      style={{ padding: "10px", borderRadius: 12, border: "1px solid #111", fontWeight: 900 }}
    />
    <button
      className="btn-ric"
      type="button"
      onClick={() => {
        const el = document.getElementById("recurring-date") as HTMLInputElement;
        if (el?.value) materializeRecurring(el.value);
        else alert("Seleziona una data");
      }}
      style={{ padding: "10px 14px", borderRadius: 12, border: "1px solid #111", background: "#fff", fontWeight: 900 }}
    >
      GENERA
    </button>
  </div>
</div>

<h1 style={{ fontSize: 22, fontWeight: 900, margin: 0  }}>Ordini</h1>

      <div style={{ marginTop: 6, fontWeight: 800, opacity: 0.8 }}>{subtitle}</div>

      <div
        style={{
          marginTop: 14,
          padding: 12,
          border: "1px solid var(--brand-100)",
              background: "var(--card)",
              boxShadow: "var(--shadow)",
          borderRadius: 14,
          display: "flex",
          gap: 10,
          flexWrap: "wrap",
          alignItems: "center",
        }}
      >
        <label style={{ fontWeight: 900 }}>
          Dal{" "}
          <input
            type="date"
            value={fromDate}
            onChange={(e) => setFromDate(e.target.value)}
            style={{ padding: 10, borderRadius: 10, border: "1px solid var(--brand-100)",
              background: "var(--card)",
              boxShadow: "var(--shadow)", marginLeft: 6 }}
          />
        </label>

        <label style={{ fontWeight: 900 }}>
          Al{" "}
          <input
            type="date"
            value={toDate}
            onChange={(e) => setToDate(e.target.value)}
            title={ricercaAttiva ? "Ricerca attiva: premi Oggi per tornare al giorno corrente" : undefined}
            style={ricercaAttiva
              ? { padding: 10, borderRadius: 10, border: "2px solid #92400e", background: "#fef3c7",
                  color: "#92400e", fontWeight: 700, boxShadow: "var(--shadow)", marginLeft: 6 }
              : { padding: 10, borderRadius: 10, border: "1px solid var(--brand-100)",
                  background: "var(--card)",
                  boxShadow: "var(--shadow)", marginLeft: 6 }}
          />
        </label>

                <label style={{ fontWeight: 900 }}>
          Cliente{" "}
          <input
            type="text"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Cerca cliente..."
            style={{
              padding: 10,
              borderRadius: 10,
              border: "1px solid var(--brand-100)",
              background: "var(--card)",
              boxShadow: "var(--shadow)",
              marginLeft: 6,
              minWidth: 220,
            }}
          />
        </label>

<button
          type="button"
          onClick={setToday}
          style={{
            padding: "10px 12px",
            borderRadius: 999,
            border: "1px solid #111",
            fontWeight: 900,
            background: "white",
            cursor: "pointer",
          }}
        >
          Oggi
        </button>

        <button
          type="button"
          onClick={setTomorrow}
          style={{
            padding: "10px 12px",
            borderRadius: 999,
            border: "1px solid #111",
            fontWeight: 900,
            background: "white",
            cursor: "pointer",
          }}
        >
          Domani
        </button>

        <button
          type="button"
          onClick={() => load()}
          style={{
            padding: "10px 14px",
            borderRadius: 12,
            border: "1px solid #111",
            background: "black",
            color: "white",
            fontWeight: 900,
            cursor: "pointer",
          }}
        >
          Cerca
        </button>

        <Link
          href="/orders/new"
          style={{
            marginLeft: 0,
            padding: "10px 14px",
            borderRadius: 12,
            border: "1px solid #111",
            textDecoration: "none",
            fontWeight: 900,
            
            color: "#111",
          }}
        >
          + Nuovo ordine
        </Link>

        <Link
          href="/orders/recurring"
          style={{
            padding: "10px 14px",
            borderRadius: 12,
            border: "1px solid #111",
            textDecoration: "none",
            fontWeight: 900,
            color: "#111",
            background: "#f5f5f5"
          }}
        >
          🔁 Clienti ricorrenti
        </Link>
        

      </div>

      {err ? <pre style={{ color: "crimson", marginTop: 12 }}>{err}</pre> : null}
      {loading ? <div style={{ marginTop: 12, opacity: 0.7, fontWeight: 800 }}>Carico...</div> : null}

      <div className="orders-table-wrap">
        <table className="orders-table">
          <thead>
            <tr>
              <SortTh label="N° ordine" short="N°" k="id" sortKey={sortKey} sortDir={sortDir} onSort={toggleSort} />
              <SortTh label="Consegna" k="order_date" sortKey={sortKey} sortDir={sortDir} onSort={toggleSort} />
              <SortTh label="Cliente" k="cliente" sortKey={sortKey} sortDir={sortDir} onSort={toggleSort} />
              <th className="act" aria-label="Azioni"></th>
            </tr>
          </thead>
          <tbody>
            {sortedRows.map((o) => (
              <tr key={o.id} onClick={() => router.push(`/orders/${o.id}`)}>
                <td className="num">{o.id}</td>
                <td className="dt">{formatDateNice(o.order_date).replace("-", "\u2011")}</td>
                <td className="cli">
                  {o.customers?.name ?? ""}
                  {o.is_recurring ? <span className="ric">🔁 RIC</span> : null}
                  {o.notes && o.notes.trim() ? <div className="tnote">📝 {o.notes.trim()}</div> : null}
                </td>
                <td className="act">
                  <button
                    type="button"
                    className="del"
                    onClick={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      deleteOrder(o.id);
                    }}
                  >
                    Elimina
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {sortedRows.length === 0 && !err && !loading ? (
          <div style={{ padding: 12, opacity: 0.7 }}>Nessun ordine in questo intervallo.</div>
        ) : null}
      </div>
    </main>
  );
}
