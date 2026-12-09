"use client";

import { useEffect, useRef, useState } from "react";
import { supabase } from "@/lib/supabaseBrowser";
import { useParams, useRouter } from "next/navigation";

type Order = {
  id: number;
  customer_id: number | null;
  order_date: string;
  status: "open" | "printed" | "cancelled" | string;
  notes?: string | null;
  customers?: { name: string | null } | null;
};

type Product = {
  id: number;
  cod: string | null;
  description: string;
};


type Customer = {
  id: number;
  name: string;
};

type OrderItem = {
  id: number;
  product_id?: number | null;
  description_override?: string | null;
  unit_type: "KG" | "CS" | "PZ";
  qty_units: number;
  products: { id?: number; cod: string | null; description: string } | null;
};

export default function OrderDetailPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const orderId = Number(params.id);

  const [order, setOrder] = useState<Order | null>(null);
  const [items, setItems] = useState<OrderItem[]>([]);
  const [err, setErr] = useState<string | null>(null);
  const [notes, setNotes] = useState<string>("");
  const [savingNotes, setSavingNotes] = useState(false);

  const [editOrderDate, setEditOrderDate] = useState<string>("");
  const [savingOrderDate, setSavingOrderDate] = useState(false);

  const isLocked = order?.status === "printed";




  const [customerQuery, setCustomerQuery] = useState<string>("");
  const [customerResults, setCustomerResults] = useState<Customer[]>([]);
  const [selectedCustomer, setSelectedCustomer] = useState<Customer | null>(null);
  const [savingCustomer, setSavingCustomer] = useState(false);

  // ricerca prodotto
  const [productQuery, setProductQuery] = useState("");
  const [productResults, setProductResults] = useState<Product[]>([]);
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);
  const [descOverride, setDescOverride] = useState<string>("");

  function editDesc() {
    const base = (descOverride || selectedProduct?.description || "").toString();
    const v = window.prompt("Descrizione riga (solo per questo ordine)", base);
    if (v === null) return; // annulla
    setDescOverride(v.toString().trim());
  }

const [activeIndex, setActiveIndex] = useState(-1);
  const itemRefs = useRef<Array<HTMLButtonElement | null>>([]);

  // aggiunta riga
  const [unitType, setUnitType] = useState<"KG" | "CS" | "PZ">("CS");
  const [qtyUnits, setQtyUnits] = useState("");

  // modifica riga
  const [editingId, setEditingId] = useState<number | null>(null);
  const [editUnitType, setEditUnitType] = useState<"KG" | "CS" | "PZ">("CS");
  const [editQtyUnits, setEditQtyUnits] = useState<string>("");
  const [editProduct, setEditProduct] = useState<Product | null>(null);
  const [rowDesc, setRowDesc] = useState<string>("");
  const [editProdQuery, setEditProdQuery] = useState<string>("");
  const [editProdResults, setEditProdResults] = useState<Product[]>([]);
  const [savingEdit, setSavingEdit] = useState(false);

  useEffect(() => {
    loadOrder();
    loadItems();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [orderId]);

  const loadOrder = async () => {
    const { data, error } = await supabase
      .from("orders").select("id,customer_id,order_date,status,notes,customers(name)")
      .eq("id", orderId)
      .single();

    if (error) {
      setErr(error.message);
      return;
    }
    setErr(null);
    setOrder(data as Order);
    setEditOrderDate(String((data as any)?.order_date ?? "").slice(0, 10));
      setNotes(String((data as any)?.notes ?? ""));
    const cname = String((data as any)?.customers?.name ?? "").trim();
    setCustomerQuery(cname);
    const cid = Number((data as any)?.customer_id ?? 0);
    if (cid && cname) setSelectedCustomer({ id: cid, name: cname });
};

  
  const saveNotes = async () => {
    if (isLocked) return alert("Ordine stampato: non puoi modificare.");
    setSavingNotes(true);
    const { error } = await supabase
      .from("orders")
      .update({ notes: (notes || "").trim() || null })
      .eq("id", orderId);

    setSavingNotes(false);
    if (error) return alert(error.message);
    await loadOrder();
  };


  const saveCustomer = async () => {
    if (isLocked) return alert("Ordine stampato: non puoi modificare.");
    if (!selectedCustomer) return alert("Seleziona un cliente");

    setSavingCustomer(true);
    const { error } = await supabase
      .from("orders")
      .update({ customer_id: selectedCustomer.id })
      .eq("id", orderId);
    setSavingCustomer(false);

    if (error) return alert(error.message);
    await loadOrder();
  };

const loadItems = async () => {
    const { data, error } = await supabase
      .from("order_items")
      .select("id,product_id,unit_type,qty_units,description_override,products(id,cod,description)")
      .eq("order_id", orderId)
      .order("id", { ascending: true });

    if (error) setErr(error.message);
    else setItems((data ?? []) as OrderItem[]);
  };


  useEffect(() => {
    if (isLocked) return;
    const q = (customerQuery || "").trim();
    if (q.length < 2) {
      setCustomerResults([]);
      if (!q) setSelectedCustomer(null);
      return;
    }

    (async () => {
      const { data, error } = await supabase
        .from("customers")
        .select("id,name")
        .eq("is_active", true)
        .ilike("name", `%${q}%`)
        .order("name", { ascending: true })
        .limit(20);

      if (error) return;
      setCustomerResults((data ?? []) as Customer[]);
    })();
  }, [customerQuery, isLocked]);

  // --- RICERCA PRODOTTI (priorità COD) ---
  const debouncedQuery = useDebouncedValue(productQuery, 220);

  useEffect(() => {
    const raw = debouncedQuery.trim();
    if (raw.length < 2) {
      setProductResults([]);
      setActiveIndex(-1);
      return;
    }

    const q = raw.toUpperCase();
    const looksLikeCode = !/\s/.test(raw) && raw.length <= 6;

    (async () => {
      setErr(null);

      const { data: exactHits, error: e0 } = await supabase
        .from("products")
        .select("id,cod,description")
        .eq("is_active", true)
        .eq("cod", q)
        .limit(5);

      if (e0) return setErr(e0.message);

      const { data: prefixHits, error: e1 } = await supabase
        .from("products")
        .select("id,cod,description")
        .eq("is_active", true)
        .ilike("cod", `${q}%`)
        .order("cod", { ascending: true })
        .limit(15);

      if (e1) return setErr(e1.message);

      let merged: Product[] = [];
      const seen = new Set<number>();

      for (const p of (exactHits ?? []) as Product[]) {
        if (!seen.has(p.id)) {
          merged.push(p);
          seen.add(p.id);
        }
      }

      for (const p of (prefixHits ?? []) as Product[]) {
        if (!seen.has(p.id)) {
          merged.push(p);
          seen.add(p.id);
        }
      }

      if (!looksLikeCode || merged.length === 0) {
        const { data: descHits, error: e2 } = await supabase
          .from("products")
          .select("id,cod,description")
          .eq("is_active", true)
          .ilike("description", `%${raw}%`)
          .order("description", { ascending: true })
          .limit(20);

        if (e2) return setErr(e2.message);

        for (const p of (descHits ?? []) as Product[]) {
          if (!seen.has(p.id)) {
            merged.push(p);
            seen.add(p.id);
          }
          if (merged.length >= 20) break;
        }
      }

      setProductResults(merged.slice(0, 20));
      setActiveIndex(merged.length > 0 ? 0 : -1);
    })();
  }, [debouncedQuery]);

  useEffect(() => {
    if (activeIndex >= 0 && activeIndex < productResults.length) {
      itemRefs.current[activeIndex]?.scrollIntoView({ block: "nearest" });
    }
  }, [activeIndex, productResults.length]);

  const chooseProduct = (p: Product) => {
    setSelectedProduct(p);
                  setDescOverride("");
setProductQuery(`${p.cod ?? ""} - ${p.description}`);
    setProductResults([]);
    setActiveIndex(-1);
  };

  const onProductKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (productResults.length === 0) return;

    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActiveIndex((i) => Math.min(i + 1, productResults.length - 1));
      return;
    }
    if (e.key === "ArrowUp") {
      e.preventDefault();
      setActiveIndex((i) => Math.max(i - 1, 0));
      return;
    }
    if (e.key === "Enter") {
      e.preventDefault();
      const idx = activeIndex >= 0 ? activeIndex : 0;
      const p = productResults[idx];
      if (p) chooseProduct(p);
      return;
    }
    if (e.key === "Escape") {
      e.preventDefault();
      setProductResults([]);
      setActiveIndex(-1);
      return;
    }
  };


  const saveOrderDate = async () => {
    if (isLocked) return alert("Ordine stampato: non puoi modificare.");
    const v = String(editOrderDate || "").slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return alert("Data non valida (YYYY-MM-DD)");

    setSavingOrderDate(true);
    const { error } = await supabase.from("orders").update({ order_date: v }).eq("id", orderId);
    setSavingOrderDate(false);

    if (error) return alert(error.message);
    await loadOrder();
  };

  const addItem = async () => {
    if (isLocked) return alert("Ordine stampato: non puoi modificare.");
    if (!selectedProduct) return alert("Seleziona un prodotto");
    if (!qtyUnits) return alert("Inserisci quantità");

    const payload = {
      order_id: orderId,
      product_id: selectedProduct.id,
      unit_type: unitType,
      qty_units: Number(qtyUnits),
      qty_kg: 0,
      description_override: (descOverride || "").trim() || null,
    };

    const { error } = await supabase.from("order_items").insert(payload);
    if (error) return alert(error.message);

    setSelectedProduct(null);
    setDescOverride("");
    setProductQuery("");
    setQtyUnits("");
    setProductResults([]);
    setActiveIndex(-1);
    await loadItems();
  };

  const startEdit = (it: OrderItem) => {
    if (isLocked) return alert("Ordine stampato: non puoi modificare.");
    setEditingId(it.id);
    setEditUnitType(it.unit_type);
    setEditQtyUnits(String(it.qty_units));
    const pid = Number(it.product_id ?? it.products?.id ?? 0);
    setEditProduct(
      pid
        ? { id: pid, cod: it.products?.cod ?? null, description: it.products?.description ?? "" }
        : null
    );
    setRowDesc((it.description_override ?? it.products?.description ?? "").toString());
    setEditProdQuery("");
    setEditProdResults([]);
  };

  const cancelEdit = () => {
    setEditingId(null);
    setEditQtyUnits("");
    setEditProduct(null);
    setRowDesc("");
    setEditProdQuery("");
    setEditProdResults([]);
  };

  // ricerca prodotto dentro la riga in modifica
  const debouncedEditQuery = useDebouncedValue(editProdQuery, 220);
  useEffect(() => {
    const raw = debouncedEditQuery.trim();
    if (raw.length < 2) {
      setEditProdResults([]);
      return;
    }
    (async () => {
      const q = raw.toUpperCase();
      const { data: byCod } = await supabase
        .from("products")
        .select("id,cod,description")
        .eq("is_active", true)
        .ilike("cod", `${q}%`)
        .order("cod", { ascending: true })
        .limit(10);
      const { data: byDesc } = await supabase
        .from("products")
        .select("id,cod,description")
        .eq("is_active", true)
        .ilike("description", `%${raw}%`)
        .order("description", { ascending: true })
        .limit(15);
      const seen = new Set<number>();
      const merged: Product[] = [];
      for (const p of [...((byCod ?? []) as Product[]), ...((byDesc ?? []) as Product[])]) {
        if (!seen.has(p.id)) {
          seen.add(p.id);
          merged.push(p);
        }
      }
      setEditProdResults(merged.slice(0, 15));
    })();
  }, [debouncedEditQuery]);

  const chooseEditProduct = (p: Product) => {
    setEditProduct(p);
    setRowDesc(p.description ?? "");
    setEditProdQuery("");
    setEditProdResults([]);
  };

  const saveEdit = async () => {
    if (!editingId) return;
    if (isLocked) return alert("Ordine stampato: non puoi modificare.");
    const n = Number(String(editQtyUnits).replace(",", "."));
    if (!Number.isFinite(n) || n <= 0) return alert("Quantità non valida");
    if (!editProduct) return alert("Seleziona un prodotto");

    const d = rowDesc.trim();
    const override = d && d !== (editProduct.description ?? "").trim() ? d : null;

    setSavingEdit(true);
    const { data, error } = await supabase
      .from("order_items")
      .update({
        product_id: editProduct.id,
        description_override: override,
        unit_type: editUnitType,
        qty_units: n,
      })
      .eq("id", editingId)
      .select("id");
    setSavingEdit(false);

    if (error) return alert(error.message);
    if (!data || data.length === 0) return alert("Modifica NON salvata: permessi insufficienti.");

    cancelEdit();
    await loadItems();
  };

  const deleteItem = async (id: number) => {
    if (isLocked) return alert("Ordine stampato: non puoi modificare.");
    if (!confirm("Cancellare questa riga?")) return;

    const { error } = await supabase.from("order_items").delete().eq("id", id);
    if (error) return alert(error.message);

    await loadItems();
  };

  // ---- modifiche non salvate (data / note) quando si esce dall'ordine ----
  const itDate = (iso: string) => {
    const [y, m, d] = String(iso || "").slice(0, 10).split("-");
    return y && m && d ? `${d}/${m}/${y}` : iso;
  };

  const pendingRef = useRef<{ date: string | null; notes: string | null; origDate: string }>({
    date: null,
    notes: null,
    origDate: "",
  });
  {
    const orig = String(order?.order_date ?? "").slice(0, 10);
    const dateDirty = !!order && !isLocked && !!editOrderDate && editOrderDate !== orig;
    const notesDirty = !!order && !isLocked && (notes || "").trim() !== String(order?.notes ?? "").trim();
    pendingRef.current = {
      date: dateDirty ? editOrderDate : null,
      notes: notesDirty ? notes : null,
      origDate: orig,
    };
  }

  // chiede conferma e salva (o scarta) le modifiche pendenti; ritorna false se il salvataggio fallisce
  const handlePendingChanges = async (): Promise<boolean> => {
    const p = pendingRef.current;
    if (p.date) {
      const ok = confirm(
        `Data modificata: da ${itDate(p.origDate)} a ${itDate(p.date)}.\n\nOK = salva la nuova data\nAnnulla = lascia la data com'era`
      );
      if (ok) {
        if (!/^\d{4}-\d{2}-\d{2}$/.test(p.date)) {
          alert("Data non valida");
          return false;
        }
        const { error } = await supabase.from("orders").update({ order_date: p.date }).eq("id", orderId);
        if (error) {
          alert("Data NON salvata: " + error.message);
          return false;
        }
      }
    }
    if (p.notes !== null) {
      const ok = confirm("Note ordine modificate.\n\nOK = salva le note\nAnnulla = lascia le note com'erano");
      if (ok) {
        const { error } = await supabase
          .from("orders")
          .update({ notes: (p.notes || "").trim() || null })
          .eq("id", orderId);
        if (error) {
          alert("Note NON salvate: " + error.message);
          return false;
        }
      }
    }
    pendingRef.current = { date: null, notes: null, origDate: p.origDate };
    return true;
  };

  // intercetta i link (menu in alto, ecc.) quando ci sono modifiche non salvate
  useEffect(() => {
    const onClick = async (e: MouseEvent) => {
      const p = pendingRef.current;
      if (!p.date && p.notes === null) return;
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as HTMLElement | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
      if (!a || a.target === "_blank") return;
      const url = new URL(a.href, window.location.href);
      if (url.origin !== window.location.origin) return;
      e.preventDefault();
      e.stopPropagation();
      if (await handlePendingChanges()) router.push(url.pathname + url.search);
    };
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      const p = pendingRef.current;
      if (!p.date && p.notes === null) return;
      e.preventDefault();
      e.returnValue = "";
    };
    document.addEventListener("click", onClick, true);
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => {
      document.removeEventListener("click", onClick, true);
      window.removeEventListener("beforeunload", onBeforeUnload);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const doneMenu = async () => {
    if (!(await handlePendingChanges())) return;
    const goNew = confirm("Vuoi inserire un altro ordine?");
    if (goNew) router.push("/orders/new");
    else router.push("/orders");
  };

  const UnitButton = ({
    t,
    value,
    onChange,
  }: {
    t: "KG" | "CS" | "PZ";
    value: string;
    onChange: (v: any) => void;
  }) => (
    <button
      type="button"
      onClick={() => onChange(t)}
      style={{
        flex: 1,
        padding: 12,
        borderRadius: 10,
        border: value === t ? "2px solid black" : "1px solid #ddd",
        background: value === t ? "black" : "white",
        color: value === t ? "white" : "black",
        fontWeight: 800,
      }}
    >
      {t}
    </button>
  );

  const statusLabel = isLocked ? "STAMPATO" : "APERTO";
  const statusColor = isLocked ? "crimson" : "#111";

  if (err) {
    return (
      <main style={{ padding: 24 }}>
        <pre style={{ color: "crimson" }}>{err}</pre>
      </main>
    );
  }

  if (!order) {
    return (
      <main style={{ padding: 24 }}>
        <p>Caricamento...</p>
      </main>
    );
  }

  return (
    <main style={{ padding: 24, fontFamily: "system-ui, sans-serif" }}>
      <div style={{ display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap", alignItems: "baseline" }}>
        <div>
          <h1 style={{ fontSize: 22, fontWeight: 900 }}>Ordine #{order.id}</h1>
      <div style={{ marginTop: 6, fontWeight: 900, display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center" }}>
        <div>Cliente:</div>

        {isLocked ? (
          <div>{order?.customers?.name ?? ""}</div>
        ) : (
          <div style={{ position: "relative", minWidth: 280, flex: 1 }}>
            <input
              value={customerQuery}
              onChange={(e) => {
                setCustomerQuery(e.target.value);
                setSelectedCustomer(null);
              }}
              placeholder="Scrivi almeno 2 lettere..."
              style={{ width: "100%", padding: "6px 10px", borderRadius: 10, border: "1px solid #111", fontWeight: 900 }}
              inputMode="search"
              autoComplete="off"
              disabled={isLocked}
            />

            {customerResults.length > 0 && !selectedCustomer && (
              <div style={{ position: "absolute", zIndex: 10, left: 0, right: 0, top: "40px", border: "1px solid #ddd", borderRadius: 10, background: "white", overflow: "hidden", maxHeight: 260, overflowY: "auto" }}>
                {customerResults.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => {
                      setSelectedCustomer(c);
                      setCustomerQuery(c.name);
                      setCustomerResults([]);
                    }}
                    style={{ width: "100%", textAlign: "left", padding: "10px 12px", border: "none", borderBottom: "1px solid #eee", background: "white", cursor: "pointer", fontWeight: 900 }}
                  >
                    {c.name}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        {!isLocked ? (
          <button
            type="button"
            onClick={saveCustomer}
            disabled={savingCustomer || !selectedCustomer}
            style={{
              padding: "6px 10px",
              borderRadius: 10,
              border: "1px solid #111",
              background: savingCustomer ? "#f2f2f2" : "white",
              fontWeight: 900,
              cursor: savingCustomer ? "not-allowed" : "pointer",
              opacity: selectedCustomer ? 1 : 0.6,
            }}
          >
            {savingCustomer ? "Salvo..." : "Salva cliente"}
          </button>
        ) : null}
      </div>
          <div style={{ marginTop: 6, opacity: 0.9, display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
            <div>
              Data:{" "}
              {isLocked ? (
                <strong>{order.order_date}</strong>
              ) : (
                <input
                  type="date"
                  value={editOrderDate}
                  onChange={(e) => setEditOrderDate(e.target.value)}
                  style={{ padding: "6px 10px", borderRadius: 10, border: "1px solid #111", fontWeight: 900 }}
                />
              )}{" "}
              · Stato: <strong style={{ color: statusColor }}>{statusLabel}</strong>
            </div>

            {!isLocked ? (
              <button
                type="button"
                onClick={saveOrderDate}
                disabled={savingOrderDate}
                style={{
                  padding: "6px 10px",
                  borderRadius: 10,
                  border: "1px solid #111",
                  background: savingOrderDate ? "#f2f2f2" : "white",
                  fontWeight: 900,
                  cursor: savingOrderDate ? "not-allowed" : "pointer",
                }}
              >
                {savingOrderDate ? "Salvo..." : "Salva data"}
              </button>
            ) : null}
          </div>
          {isLocked ? (
            <div style={{ marginTop: 6, color: "crimson", fontWeight: 900 }}>
              Ordine stampato: modifiche bloccate
            </div>
          ) : null}
        </div>

        <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
          <button
            onClick={async () => {
              if (await handlePendingChanges()) router.push(`/orders/${orderId}/print`);
            }}
            style={{ padding: 10, borderRadius: 10, border: "1px solid #111", background: "white", fontWeight: 900, cursor: "pointer" }}
          >
            🖨️ Stampa
          </button>

          <button
            onClick={doneMenu}
            style={{
              padding: 10,
              borderRadius: 10,
              border: "1px solid #111",
              background: "black",
              color: "white",
              fontWeight: 900,
              cursor: "pointer",
            }}
          >
            Finito (menu)
          </button>
        </div>
      </div>

      
      <section style={{ marginTop: 18 }}>
        <h2 style={{ fontSize: 16, fontWeight: 900 }}>Note ordine</h2>

        <div style={{ marginTop: 10, maxWidth: 720, opacity: isLocked ? 0.6 : 1 }}>
          <textarea
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Scrivi una nota per la preparazione (verrà stampata nell'ordine)..."
            rows={3}
            style={{
              width: "100%",
              padding: 12,
              borderRadius: 12,
              border: "1px solid #ddd",
              fontFamily: "inherit",
              resize: "vertical",
            }}
            disabled={isLocked}
          />

          <div style={{ marginTop: 10, display: "flex", gap: 10, flexWrap: "wrap" }}>
            <button
              type="button"
              onClick={saveNotes}
              disabled={isLocked || savingNotes}
              style={{
                padding: "10px 14px",
                borderRadius: 12,
                border: "1px solid #111",
                background: savingNotes ? "#f2f2f2" : "white",
                fontWeight: 900,
                cursor: (isLocked || savingNotes) ? "not-allowed" : "pointer",
              }}
            >
              {savingNotes ? "Salvo..." : "Salva note"}
            </button>

            <div style={{ opacity: 0.7, fontWeight: 900 }}>
              {isLocked ? "Bloccato (stampato)" : "Le note si stampano nell'ordine"}
            </div>
          </div>
        </div>
      </section>

<section style={{ marginTop: 24 }}>
        <h2 style={{ fontSize: 16, fontWeight: 900 }}>Aggiungi prodotto</h2>

        <div style={{ marginTop: 10, maxWidth: 520, position: "relative", opacity: isLocked ? 0.6 : 1 }}>
          <input
            value={productQuery}
            onChange={(e) => {
              setProductQuery(e.target.value);
              setSelectedProduct(null);
            }}
            onKeyDown={onProductKeyDown}
            placeholder="Scrivi COD (priorità) o descrizione..."
            style={{ padding: 12, width: "100%", borderRadius: 10, border: "1px solid #ddd" }}
            inputMode="search"
            autoComplete="off"
            disabled={isLocked}
          />

          {productResults.length > 0 && !isLocked && (
            <div
              style={{
                position: "absolute",
                zIndex: 10,
                left: 0,
                right: 0,
                top: "50px",
                border: "1px solid #ddd",
                borderRadius: 10,
                background: "white",
                overflow: "hidden",
                maxHeight: 260,
                overflowY: "auto",
              }}
            >
              {productResults.map((p, idx) => (
                <button
                  key={p.id}
                  ref={(el) => {
                    itemRefs.current[idx] = el;
                  }}
                  onMouseEnter={() => setActiveIndex(idx)}
                  onClick={() => chooseProduct(p)}
                  style={{
                    display: "block",
                    width: "100%",
                    textAlign: "left",
                    padding: "12px 12px",
                    border: "none",
                    cursor: "pointer",
                    background: idx === activeIndex ? "#111" : "white",
                    color: idx === activeIndex ? "white" : "#111",
                  }}
                >
                  <div style={{ fontWeight: 900 }}>{p.cod ?? ""}</div>
                  <div style={{ fontSize: 12, opacity: idx === activeIndex ? 0.9 : 0.7 }}>
                    {p.description}
                  </div>
                </button>
              ))}
            </div>
          )}

          <div style={{ marginTop: 12, display: "flex", gap: 10 }}>
            <UnitButton t="KG" value={unitType} onChange={setUnitType} />
            <UnitButton t="CS" value={unitType} onChange={setUnitType} />
            <UnitButton t="PZ" value={unitType} onChange={setUnitType} />
          </div>

          <input
            type="number"
            placeholder="Quantità"
            value={qtyUnits}
            onChange={(e) => setQtyUnits(e.target.value)}
            style={{ marginTop: 10, padding: 12, width: "100%", borderRadius: 10, border: "1px solid #ddd" }}
            disabled={isLocked}
          />

          <div style={{ display: "flex", gap: 10, marginTop: 10, flexWrap: "wrap" }}>
        <button
          type="button"
          onClick={editDesc}
          style={{
            padding: "12px 14px",
            borderRadius: 12,
            border: "1px solid #111",
            background: "white",
            fontWeight: 900,
            cursor: "pointer",
          }}
        >
          ✎ Modifica descrizione (opzionale)
        </button>
<div style={{ marginTop: 6, fontWeight: 900, opacity: 0.85 }}>Override corrente: {descOverride || "(vuoto)"}</div>
      </div>
      <button
            onClick={addItem}
            disabled={isLocked}
            style={{
              marginTop: 10,
              padding: 12,
              background: isLocked ? "#f2f2f2" : "black",
              color: isLocked ? "#666" : "white",
              width: "100%",
              borderRadius: 10,
              fontWeight: 900,
              cursor: isLocked ? "not-allowed" : "pointer",
            }}
          >
            Aggiungi
          </button>
        </div>
      </section>

      <section style={{ marginTop: 30 }}>
        <h2 style={{ fontSize: 16, fontWeight: 900 }}>Righe ordine</h2>

        {items.length === 0 ? (
          <p style={{ marginTop: 10, opacity: 0.7 }}>Nessuna riga inserita.</p>
        ) : (
          <div style={{ marginTop: 12, display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: 10, maxWidth: 820 }}>
            {items.map((it) => {
              const isEditing = editingId === it.id;
              const btn = (extra: React.CSSProperties = {}): React.CSSProperties => ({
                padding: "10px 12px",
                borderRadius: 10,
                background: "white",
                color: "#111",
                fontWeight: 900,
                border: "1px solid #111",
                cursor: isLocked ? "not-allowed" : "pointer",
                opacity: isLocked ? 0.6 : 1,
                fontFamily: "inherit",
                ...extra,
              });

              if (!isEditing) {
                return (
                  <div
                    key={it.id}
                    style={{
                      border: "1px solid #e5e5e5",
                      borderRadius: 12,
                      padding: "10px 12px",
                      background: "white",
                      display: "flex",
                      gap: 10,
                      alignItems: "center",
                      flexWrap: "wrap",
                    }}
                  >
                    <div style={{ flex: "1 1 220px", minWidth: 0 }}>
                      <div style={{ fontWeight: 900, overflowWrap: "anywhere" }}>
                        {it.description_override ?? it.products?.description ?? ""}
                        {it.description_override ? " ✎" : ""}
                      </div>
                      <div style={{ fontSize: 12, opacity: 0.7 }}>{it.products?.cod ?? ""}</div>
                    </div>
                    <strong style={{ whiteSpace: "nowrap", fontSize: 16 }}>
                      {it.qty_units} {it.unit_type}
                    </strong>
                    <div style={{ display: "flex", gap: 8 }}>
                      <button onClick={() => startEdit(it)} disabled={isLocked || editingId !== null} style={btn({ opacity: isLocked || editingId !== null ? 0.5 : 1 })}>
                        Modifica
                      </button>
                      <button onClick={() => deleteItem(it.id)} disabled={isLocked} style={btn({ color: "crimson", border: "1px solid crimson" })}>
                        Cancella
                      </button>
                    </div>
                  </div>
                );
              }

              return (
                <div
                  key={it.id}
                  style={{ border: "2px solid #111", borderRadius: 12, padding: 12, background: "#fafafa", display: "grid", gap: 10 }}
                >
                  <div style={{ fontWeight: 900 }}>Modifica riga</div>

                  <div>
                    <div style={{ fontSize: 12, fontWeight: 900, opacity: 0.7, marginBottom: 4 }}>Articolo</div>
                    <div style={{ fontWeight: 900 }}>
                      {editProduct ? `${editProduct.cod ?? ""} - ${editProduct.description}` : "(nessun prodotto)"}
                    </div>
                    <div style={{ position: "relative", marginTop: 6 }}>
                      <input
                        value={editProdQuery}
                        onChange={(e) => setEditProdQuery(e.target.value)}
                        placeholder="Cambia articolo: scrivi COD o descrizione..."
                        style={{ padding: 10, width: "100%", borderRadius: 10, border: "1px solid #ddd", boxSizing: "border-box" }}
                        inputMode="search"
                        autoComplete="off"
                      />
                      {editProdResults.length > 0 && (
                        <div style={{ position: "absolute", zIndex: 20, left: 0, right: 0, top: 46, border: "1px solid #ddd", borderRadius: 10, background: "white", maxHeight: 240, overflowY: "auto" }}>
                          {editProdResults.map((p) => (
                            <button
                              key={p.id}
                              type="button"
                              onClick={() => chooseEditProduct(p)}
                              style={{ display: "block", width: "100%", textAlign: "left", padding: "10px 12px", border: "none", borderBottom: "1px solid #eee", background: "white", cursor: "pointer", fontFamily: "inherit" }}
                            >
                              <div style={{ fontWeight: 900 }}>{p.cod ?? ""}</div>
                              <div style={{ fontSize: 12, opacity: 0.7 }}>{p.description}</div>
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>

                  <div>
                    <div style={{ fontSize: 12, fontWeight: 900, opacity: 0.7, marginBottom: 4 }}>Descrizione (solo per questo ordine)</div>
                    <input
                      value={rowDesc}
                      onChange={(e) => setRowDesc(e.target.value)}
                      style={{ padding: 10, width: "100%", borderRadius: 10, border: "1px solid #ddd", boxSizing: "border-box", fontWeight: 700 }}
                    />
                  </div>

                  <div>
                    <div style={{ fontSize: 12, fontWeight: 900, opacity: 0.7, marginBottom: 4 }}>Quantità</div>
                    <div style={{ display: "flex", gap: 8 }}>
                      <UnitButton t="KG" value={editUnitType} onChange={setEditUnitType} />
                      <UnitButton t="CS" value={editUnitType} onChange={setEditUnitType} />
                      <UnitButton t="PZ" value={editUnitType} onChange={setEditUnitType} />
                    </div>
                    <input
                      type="number"
                      inputMode="decimal"
                      value={editQtyUnits}
                      onChange={(e) => setEditQtyUnits(e.target.value)}
                      style={{ marginTop: 8, padding: 10, width: "100%", borderRadius: 10, border: "1px solid #ddd", boxSizing: "border-box" }}
                    />
                  </div>

                  <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                    <button onClick={saveEdit} disabled={savingEdit} style={btn({ background: "black", color: "white", opacity: savingEdit ? 0.6 : 1 })}>
                      {savingEdit ? "Salvo..." : "Salva riga"}
                    </button>
                    <button onClick={cancelEdit} style={btn()}>
                      Annulla
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </main>
  );
}

function useDebouncedValue<T>(value: T, delayMs: number) {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), delayMs);
    return () => clearTimeout(t);
  }, [value, delayMs]);
  return v;
}
