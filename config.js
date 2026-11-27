// Configure the backend URL here when deploying the static client.
window.MATCHMAKING_CONFIG = {
  apiBaseUrl: window.MATCHMAKING_API_URL
    || new URLSearchParams(window.location.search).get("api")
    || "http://localhost:8082"
};
