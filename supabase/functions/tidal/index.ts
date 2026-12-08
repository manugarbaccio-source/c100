// Función "tidal": recibe {tid} (id de Tidal de un tema) y devuelve los temas parecidos según Tidal.
// Usa las llaves TIDAL_CLIENT_ID y TIDAL_CLIENT_SECRET guardadas en Secrets.
const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (b: unknown) => new Response(JSON.stringify(b), { headers: { ...cors, "Content-Type": "application/json" } });
let tok: { v: string; exp: number } | null = null;

async function token() {
  if (tok && tok.exp > Date.now() + 60000) return tok.v;
  const id = Deno.env.get("TIDAL_CLIENT_ID") ?? "", sec = Deno.env.get("TIDAL_CLIENT_SECRET") ?? "";
  if (!id || !sec) throw new Error("faltan las llaves de Tidal en Secrets");
  const r = await fetch("https://auth.tidal.com/v1/oauth2/token", {
    method: "POST",
    headers: { Authorization: "Basic " + btoa(id.trim() + ":" + sec.trim()), "Content-Type": "application/x-www-form-urlencoded" },
    body: "grant_type=client_credentials",
  });
  const t = await r.text();
  if (!r.ok) throw new Error("token " + r.status + " " + t.slice(0, 300));
  const j = JSON.parse(t);
  tok = { v: j.access_token, exp: Date.now() + (j.expires_in ?? 3600) * 1000 };
  return tok.v;
}

async function api(path: string) {
  const r = await fetch("https://openapi.tidal.com/v2/" + path, {
    headers: { Authorization: "Bearer " + (await token()), Accept: "application/vnd.api+json" },
  });
  const t = await r.text();
  if (!r.ok) throw new Error(path.split("?")[0] + " " + r.status + " " + t.slice(0, 300));
  return JSON.parse(t);
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    // solo usuarios que entraron a la app
    let pub = Deno.env.get("SUPABASE_ANON_KEY") ?? "";
    try { const k = JSON.parse(Deno.env.get("SUPABASE_PUBLISHABLE_KEYS") ?? "{}"); pub = (k.default ?? Object.values(k)[0] ?? pub) as string; } catch (_) { /* sigue con anon */ }
    const who = await fetch(Deno.env.get("SUPABASE_URL") + "/auth/v1/user", {
      headers: { Authorization: req.headers.get("Authorization") ?? "", apikey: pub },
    });
    if (!who.ok) return new Response(JSON.stringify({ ok: false, error: "no autorizado" }), { status: 401, headers: { ...cors, "Content-Type": "application/json" } });
    const { tid } = await req.json();
    if (!tid) throw new Error("falta tid");
    const rel = await api(`tracks/${encodeURIComponent(tid)}/relationships/similarTracks?countryCode=AR`);
    const ids: string[] = (rel.data ?? []).map((x: { id: string }) => x.id).slice(0, 20);
    let tracks: unknown[] = [];
    if (ids.length) {
      const d = await api(`tracks?countryCode=AR&filter%5Bid%5D=${ids.join(",")}&include=artists`);
      const arts = new Map((d.included ?? []).filter((x: any) => x.type === "artists").map((x: any) => [x.id, x.attributes?.name]));
      const by = new Map((d.data ?? []).map((t: any) => [t.id, t]));
      tracks = ids.map((id) => by.get(id)).filter(Boolean).map((t: any) => ({
        id: +t.id,
        title: t.attributes?.title,
        version: t.attributes?.version ?? null,
        isrc: t.attributes?.isrc ?? null,
        bpm: t.attributes?.bpm ?? null,
        artists: (t.relationships?.artists?.data ?? []).map((a: any) => arts.get(a.id)).filter(Boolean),
      }));
    }
    return json({ ok: true, tracks });
  } catch (e) {
    return json({ ok: false, error: String((e as Error).message ?? e) });
  }
});
