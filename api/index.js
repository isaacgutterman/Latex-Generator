const { handleRequest } = require("../editor/serve");

module.exports = function handler(req, res) {
  const url = req.url || "/";
  const split = url.indexOf("?");
  const pathname = split < 0 ? url : url.slice(0, split);
  const query = split < 0 ? "" : url.slice(split);
  if (pathname === "/api" || pathname === "/api/") {
    req.url = "/" + query;
  } else if (pathname.startsWith("/api/")) {
    req.url = pathname.slice(4) + query;
  }
  return handleRequest(req, res);
};
