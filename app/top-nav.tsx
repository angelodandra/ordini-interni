"use client";

import Link from "next/link";
import Image from "next/image";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { supabase } from "@/lib/supabaseBrowser";

function isActive(pathname: string, href: string) {
  if (href === "/") return pathname === "/";
  return pathname === href || pathname.startsWith(href + "/");
}

export default function TopNav() {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [myRole, setMyRole] = useState("viewer");

  useEffect(() => setOpen(false), [pathname]);

  // altezza della barra in alto, usata dalle tabelle per tenere ferme le intestazioni subito sotto
  const headerRef = useRef<HTMLElement>(null);
  useEffect(() => {
    const el = headerRef.current;
    if (!el) return;
    const set = () => document.documentElement.style.setProperty("--topnav-h", `${el.offsetHeight}px`);
    set();
    const ro = new ResizeObserver(set);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const loadMyRole = async () => {
    try {
      const { data } = await supabase.auth.getUser();
      const uid = data?.user?.id;
      if (!uid) return setMyRole("viewer");
      const { data: p } = await supabase.from("profiles").select("role").eq("id", uid).maybeSingle();
      setMyRole((p?.role ?? "viewer").toString());
    } catch {
      setMyRole("viewer");
    }
  };

  useEffect(() => { loadMyRole(); }, []);

  const NavLink = ({ href, label }: { href: string; label: string }) => {
    const active = isActive(pathname, href);
    return (
      <Link
        href={href}
        className="topnav-link"
        style={{
          padding: "10px 12px",
          borderRadius: 12,
          textDecoration: "none",
          fontWeight: 900,
          color: active ? "black" : "white",
          background: active ? "white" : "transparent",
          border: "1px solid rgba(255,255,255,0.25)",
          display: "inline-block",
          whiteSpace: "nowrap",
        }}
      >
        {label}
      </Link>
    );
  };

  const materializeRecurring = async (dateISO: string) => {
    try {
      const r = await fetch("/api/admin/materialize-recurring", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ order_date: dateISO }),
      });

      const ct = r.headers.get("content-type") || "";
      if (!ct.includes("application/json")) throw new Error("API non disponibile (risposta non JSON)");
      const j = await r.json();
      if (!j.ok) throw new Error(j.error || "Errore");

      alert(`Ricorrenti creati: ${j.created} | Saltati: ${j.skipped}`);
    } catch (e) {
      alert((e && e.message) ? e.message : "Errore");
    }
  };

  const AdminLink = ({ href, label }: { href: string; label: string }) => {
    const active = isActive(pathname, href);
    return (
      <Link
        href={href}
        style={{
          padding: "12px 14px",
          textDecoration: "none",
          fontWeight: 900,
          color: active ? "black" : "#111",
          background: active ? "#fff" : "#f5f5f5",
          borderRadius: 12,
          border: "1px solid #ddd",
          display: "block",
        }}
      >
        {label}
      </Link>
    );
  };

  return (
    <header
      ref={headerRef}
      style={{
        position: "sticky",
        top: 0,
        zIndex: 50,
        background: "black",
        borderBottom: "1px solid rgba(255,255,255,0.15)",
      }}
    >
      <style>{`
        .brand-text { display: none; }
        @media (min-width: 700px) { .brand-text { display: inline; } }
        .topnav-links { min-width: 0; overflow-x: auto; scrollbar-width: none; }
        .topnav-links::-webkit-scrollbar { display: none; }
        @media (max-width: 600px) {
          .topnav-bar { padding: 10px 10px !important; gap: 8px !important; }
          .topnav-links { gap: 5px !important; }
          .topnav-link { padding: 7px 8px !important; font-size: 13px; border-radius: 10px !important; }
        }
        @media (max-width: 430px) { .topnav-logo { display: none !important; } }
        .topnav-menu { flex: 0 0 auto; }
      `}</style>

      <div
        className="topnav-bar"
        style={{
          maxWidth: 1200,
          margin: "0 auto",
          padding: "12px 14px",
          display: "flex",
          alignItems: "center",
          gap: 10,
        }}
      >
        <Link
          href="/orders"
          className="topnav-logo"
          style={{
            display: "flex",
            alignItems: "center",
            gap: 10,
            color: "white",
            textDecoration: "none",
            fontWeight: 900,
            letterSpacing: 0.2,
            marginRight: 6,
            whiteSpace: "nowrap",
          }}
        >
          <span
            style={{
              width: 44,
              height: 44,
              borderRadius: 14,
              background: "white",
              display: "grid",
              placeItems: "center",
              boxShadow: "0 2px 8px rgba(0,0,0,0.35)",
              border: "1px solid rgba(0,0,0,0.08)",
              overflow: "hidden",
              flex: "0 0 auto",
            }}
          >
            <Image
              src="/logo.jpg"
              alt="Logo"
              width={40}
              height={40}
              style={{ objectFit: "contain" }}
              priority
            />
          </span>

          <span className="brand-text" style={{ fontWeight: 900 }}>
            ORDINI INTERNI
          </span>
        </Link>

        <nav className="topnav-links" style={{ display: "flex", gap: 8, alignItems: "center", flex: 1 }}>
          <NavLink href="/orders" label="Ordini" />
          <NavLink href="/prints" label="Stampe" />
          <NavLink href="/inventory" label="Inventario" />
          <NavLink href="/vendite" label="Controllo" />
        </nav>

        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-label="Apri menu"
          className="topnav-menu"
          style={{
            padding: "10px 12px",
            borderRadius: 12,
            border: "1px solid rgba(255,255,255,0.25)",
            background: "transparent",
            color: "white",
            fontWeight: 900,
            cursor: "pointer",
          }}
        >
          ☰
        </button>
      </div>

      {open ? (
        <div style={{ background: "white", borderTop: "1px solid #eee" }}>
          <div
            style={{
              maxWidth: 1200,
              margin: "0 auto",
              padding: 14,
              display: "grid",
              gap: 14,
            }}
          >
            <div>
              <div style={{ fontWeight: 900, opacity: 0.7, marginBottom: 8 }}>RICORRENTI</div>

              <div style={{ display: "grid", gap: 10 }}>
                <AdminLink href="/orders/recurring" label="Clienti ricorrenti" />

                <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
                  <button
                    type="button"
                    onClick={() => materializeRecurring(new Date().toISOString().slice(0, 10))}
                    style={{
                      padding: "12px 14px",
                      borderRadius: 12,
                      border: "1px solid #ddd",
                      background: "#f5f5f5",
                      fontWeight: 900,
                      cursor: "pointer",
                    }}
                  >
                    Genera oggi
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      const d = new Date();
                      d.setDate(d.getDate() + 1);
                      materializeRecurring(d.toISOString().slice(0, 10));
                    }}
                    style={{
                      padding: "12px 14px",
                      borderRadius: 12,
                      border: "1px solid #ddd",
                      background: "#f5f5f5",
                      fontWeight: 900,
                      cursor: "pointer",
                    }}
                  >
                    Genera domani
                  </button>
                </div>
              </div>
            </div>

            <div>
              <div style={{ fontWeight: 900, opacity: 0.7, marginBottom: 8 }}>AMMINISTRAZIONE</div>
              <div style={{ display: "grid", gap: 10 }}>
                {(myRole === "admin" || myRole === "master") ? (
                  <AdminLink href="/admin/users" label="Gestione utenti" />
                ) : null}

                <AdminLink href="/customers" label="Clienti" />
                <AdminLink href="/products" label="Prodotti" />
                <AdminLink href="/prints/cleanup" label="Pulizia DB" />
              </div>
            </div>
          </div>
        </div>
      ) : null}
    </header>
  );
}
