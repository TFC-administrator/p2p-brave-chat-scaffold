export default {
  async fetch(req, env, ctx) {
    const url = new URL(req.url);
    if (url.pathname === "/health") return new Response("ok");

    // Route: /room/:slug/(offer|answer|get)
    const [, , slug, action] = url.pathname.split("/");
    if (!slug) return new Response("Missing room slug", { status: 400 });
    const id = env.ROOM.idFromName(slug);
    const obj = env.ROOM.get(id);
    return obj.fetch(req);
  }
};

export class Room {
  constructor(state, env) {
    this.state = state;
    this.env = env;
    // Ephemeral in-memory state only
    this.sessions = new Map(); // key -> { offer, answer, createdAt }
  }

  // Evict entries older than TTL seconds
  gc(ttl = 600) {
    const now = Date.now();
    for (const [k, v] of this.sessions.entries()) {
      if (!v.createdAt || now - v.createdAt > ttl * 1000) this.sessions.delete(k);
    }
  }

  async fetch(req) {
    const url = new URL(req.url);
    const method = req.method;
    const [, , slug, action] = url.pathname.split("/");
    const key = url.searchParams.get("key") || crypto.randomUUID();
    this.gc();

    if (method === "POST" && action === "offer") {
      const offer = await req.json();
      this.sessions.set(key, { offer, createdAt: Date.now() });
      return Response.json({ key });
    }

    if (method === "POST" && action === "answer") {
      const body = await req.json();
      const entry = this.sessions.get(key);
      if (!entry || !entry.offer) return new Response("No offer", { status: 404 });
      entry.answer = body.answer;
      return Response.json({ ok: true });
    }

    if (method === "GET" && action === "get") {
      const entry = this.sessions.get(key);
      if (!entry) return new Response("Not found", { status: 404 });
      return Response.json({ offer: entry.offer, answer: entry.answer || null });
    }

    return new Response("Not found", { status: 404 });
  }
}
