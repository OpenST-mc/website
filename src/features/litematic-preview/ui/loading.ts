// Share loading controls without creating circular module imports.
/** Display the shared preview loading overlay. */
export function showLoading(): void {
  document.getElementById("loading-overlay")?.classList.remove("hidden");
}

/** Hide the shared preview loading overlay. */
export function hideLoading(): void {
  document.getElementById("loading-overlay")?.classList.add("hidden");
}
