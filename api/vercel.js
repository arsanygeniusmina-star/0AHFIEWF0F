module.exports = async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store, max-age=0");
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return res.status(405).json({ message: "Method not allowed." });
  }
  const authorization = req.headers.authorization || "";
  if (!/^Bearer\\s+\\S+$/i.test(authorization)) {
    return res.status(401).json({ message: "Add your Vercel API token in Project Atlas Settings." });
  }
  const teamId = typeof req.query.teamId === "string" ? req.query.teamId : "";
  const slug = typeof req.query.slug === "string" ? req.query.slug : "";
  if (teamId && !/^team_[A-Za-z0-9]+$/.test(teamId)) {
    return res.status(400).json({ message: "The Vercel Team ID is not in the expected format." });
  }
  const upstreamUrl = new URL("https://api.vercel.com/v9/projects");
  upstreamUrl.searchParams.set("limit", "100");
  if (teamId) upstreamUrl.searchParams.set("teamId", teamId);
  else if (slug) upstreamUrl.searchParams.set("slug", slug);
  try {
    const upstream = await fetch(upstreamUrl, {
      method: "GET",
      headers: { Authorization: authorization, Accept: "application/json" },
      signal: AbortSignal.timeout(12000)
    });
    const payload = await upstream.json().catch(() => ({}));
    if (!upstream.ok) {
      const detail = payload?.error?.message || payload?.message || "Vercel rejected the request.";
      return res.status(upstream.status).json({ message: String(detail).slice(0, 220) });
    }
    return res.status(200).json(payload);
  } catch (error) {
    return res.status(502).json({
      message: error?.name === "TimeoutError" || error?.name === "AbortError"
        ? "Vercel did not respond within 12 seconds."
        : "Could not reach the Vercel API from the server."
    });
  }
};
