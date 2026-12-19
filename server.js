"use strict";

const BOOKORBIT_SCRIPT = "bookorbit-companion";
const SERIES_PATH = /^\/series(?:\/(\d+))?\/?$/;

function isLocalHost(hostname) {
  if (
    hostname === "localhost" || hostname.endsWith(".localhost") ||
    hostname.endsWith(".local") || hostname.endsWith(".home.arpa")
  ) return true;
  if (/^(?:\d+\.){3}\d+$/.test(hostname)) {
    const [first, second] = hostname.split(".").map(Number);
    return first === 10 || first === 127 || (first === 192 && second === 168) ||
      (first === 172 && second >= 16 && second <= 31) || (first === 169 && second === 254);
  }
  return hostname === "[::1]" || /^\[(?:f[cd][\da-f]{2}|fe[89ab][\da-f]):/i.test(hostname);
}

function parseBookOrbitOrigin(value) {
  const error =
    "Enter the base address of your BookOrbit server. HTTP is supported for local addresses.";
  let url;
  try {
    url = new URL(value.trim());
  } catch {
    throw new Error(error);
  }
  const allowedProtocol = url.protocol === "https:" ||
    (url.protocol === "http:" && isLocalHost(url.hostname));
  if (
    !allowedProtocol || url.username || url.password || url.pathname !== "/" ||
    url.search || url.hash || url.hostname.includes("*")
  ) throw new Error(error);
  return url;
}

function hostPattern(url) {
  return `${url.protocol}//${url.hostname}/*`;
}
