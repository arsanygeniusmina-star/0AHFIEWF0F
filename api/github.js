module.exports = async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store, max-age=0");
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return res.status(405).json({ message: "Method not allowed." });
  }
  const username = typeof req.query.username === "string" ? req.query.username.trim() : "";
  const includePrivate = req.query.private === "1";
  if (!/^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$/.test(username)) {
    return res.status(400).json({ message: "Enter a valid GitHub username in Settings." });
  }
  const authorization = req.headers.authorization || "";
  if (includePrivate && !/^Bearer\\s+\\S+$/i.test(authorization)) {
    return res.status(401).json({ message: "Add your GitHub read-only token in Project Atlas Settings." });
  }
  const upstreamUrl = includePrivate
    ? new URL("https://api.github.com/user/repos?per_page=100&sort=updated&affiliation=owner,collaborator,organization_member")
    : new URL("https://api.github.com/users/" + encodeURIComponent(username) + "/repos?per_page=100&sort=updated&type=owner");
  const headers = {
    Accept: "application/vnd.github+json",
    "X-GitHub-Api-Version": "2022-11-28",
    "User-Agent": "Arsear-Project-Atlas"
  };
  if (includePrivate) headers.Authorization = authorization;
  try {
    const upstream = await fetch(upstreamUrl, {
      method: "GET", headers, signal: AbortSignal.timeout(12000)
    });
    const payload = await upstream.json().catch(() => ({}));
    if (!upstream.ok) {
      const detail = payload?.message || "GitHub rejected the request.";
      return res.status(upstream.status).json({ message: String(detail).slice(0, 220) });
    }
    return res.status(200).json(payload);
  } catch (error) {
    return res.status(502).json({
      message: error?.name === "TimeoutError" || error?.name === "AbortError"
        ? "GitHub did not respond within 12 seconds."
        : "Could not reach the GitHub API from the server."
    });
  }
};
