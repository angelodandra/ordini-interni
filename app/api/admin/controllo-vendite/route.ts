import { NextResponse } from "next/server";
import { supabaseServer } from "@/lib/supabaseServer";
import { supabaseServerClient } from "@/lib/supabaseServerClient";

// CONTROLLO VENDITE (sola lettura): righe ordinate in un periodo per gli articoli che contengono le parole cercate.
// Visibile a tutti gli operatori collegati (scelta del titolare 16/12/2026): senza accesso non risponde.

const PAGINA = 1000; // Supabase restituisce al massimo 1000 righe per richiesta: si legge a pagine

function parole(testo: string) {
  return testo
    .toLowerCase()
    .split(/\s+/)
    .map((p) => p.trim())
    .filter(Boolean)
    .slice(0, 6);
}

function contieneTutte(testo: string, ps: string[]) {
  const t = testo.toLowerCase();
  return ps.every((p) => t.includes(p));
}

async function leggiTutto(costruisci: (da: number, a: number) => any) {
  const out: any[] = [];
  for (let da = 0; da < 200000; da += PAGINA) {
    const { data, error } = await costruisci(da, da + PAGINA - 1);
    if (error) throw new Error(error.message);
    out.push(...(data ?? []));
    if (!data || data.length < PAGINA) break;
  }
  return out;
}

export async function POST(req: Request) {
  try {
    // 1) chi sta chiedendo?
    const sb = await supabaseServerClient();
    const { data: u } = await sb.auth.getUser();
    const uid = u?.user?.id;
    if (!uid) return NextResponse.json({ ok: false, error: "Accesso richiesto" }, { status: 401 });


    // 2) cosa vuole vedere
    const body = await req.json().catch(() => ({}));
    const from = String(body?.from ?? "").slice(0, 10);
    const to = String(body?.to ?? "").slice(0, 10);
    const ps = parole(String(body?.q ?? ""));
    if (!/^\d{4}-\d{2}-\d{2}$/.test(from) || !/^\d{4}-\d{2}-\d{2}$/.test(to)) {
      return NextResponse.json({ ok: false, error: "Date non valide" }, { status: 400 });
    }
    if (from > to) return NextResponse.json({ ok: false, error: "Intervallo non valido" }, { status: 400 });
    const sel = "id,unit_type,qty_units,description_override,product_id,products(cod,description),orders!inner(id,order_date,customers(name))";
    const righe: any[] = [];
    let idOk = new Set<number>();

    if (ps.length === 0) {
      // nessuna parola: tutto quello che e' stato ordinato nel periodo
      righe.push(
        ...(await leggiTutto((da, a) =>
          supabaseServer
            .from("order_items")
            .select(sel)
            .gte("orders.order_date", from)
            .lte("orders.order_date", to)
            .order("id")
            .range(da, a)
        ))
      );
    } else {
    // 3) articoli che contengono TUTTE le parole (in COD o descrizione)
    const prodotti = await leggiTutto((da, a) =>
      supabaseServer.from("products").select("id,cod,description").order("id").range(da, a)
    );
    idOk = new Set<number>(
      prodotti
        .filter((p: any) => contieneTutte(`${p.cod ?? ""} ${p.description ?? ""}`, ps))
        .map((p: any) => Number(p.id))
    );

    // 4) righe ordinate nel periodo: articoli trovati + righe con descrizione cambiata a mano che contiene le parole
    const ids = Array.from(idOk);
    for (let i = 0; i < ids.length; i += 200) {
      const blocco = ids.slice(i, i + 200);
      righe.push(
        ...(await leggiTutto((da, a) =>
          supabaseServer
            .from("order_items")
            .select(sel)
            .in("product_id", blocco)
            .gte("orders.order_date", from)
            .lte("orders.order_date", to)
            .order("id")
            .range(da, a)
        ))
      );
    }

    const conOverride = await leggiTutto((da, a) =>
      supabaseServer
        .from("order_items")
        .select(sel)
        .ilike("description_override", `%${ps[0].replace(/[%_]/g, "")}%`)
        .gte("orders.order_date", from)
        .lte("orders.order_date", to)
        .order("id")
        .range(da, a)
    );
    const giaPresi = new Set(righe.map((r) => r.id));
    for (const r of conOverride) {
      if (!giaPresi.has(r.id) && contieneTutte(String(r.description_override ?? ""), ps)) righe.push(r);
    }
    }

    // 5) risposta semplice: una riga per riga d'ordine con quantita' > 0
    const out = righe
      .map((r: any) => ({
        data: r.orders?.order_date ?? "",
        ordine: r.orders?.id ?? null,
        cliente: (r.orders?.customers?.name ?? "—").toString(),
        cod: (r.products?.cod ?? "").toString(),
        descrizione: (r.products?.description ?? "").toString(),
        descrizione_ordine: r.description_override ? String(r.description_override) : null,
        unita: String(r.unit_type ?? "").toUpperCase(),
        qta: Number(r.qty_units ?? 0),
      }))
      .filter((r) => r.qta > 0 && r.data)
      .sort((a, b) => a.data.localeCompare(b.data));

    return NextResponse.json({ ok: true, righe: out, articoli_trovati: idOk.size });
  } catch (err: any) {
    return NextResponse.json({ ok: false, error: err?.message ?? "Errore" }, { status: 500 });
  }
}
