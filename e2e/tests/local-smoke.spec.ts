import { expect, test } from "@playwright/test";

// Smoke de modo local (@smoke, add-local-dev-onboarding 7.1).
// Pensado para `docker compose up` con el .env.example sin modificar: login de desarrollo,
// sin LLM ni OAuth. El turno sale en RAW con aviso explícito (no hay LLM configurado).

test("@smoke login de desarrollo, catálogo, nueva partida y un turno RAW", async ({ page }) => {
  await page.goto("/");

  // Sin proveedores externos: solo debe aparecer el login de desarrollo.
  await expect(page.getByRole("link", { name: "Sign in with Google" })).toHaveCount(0);
  await page.getByLabel("Name (development login)").fill("smoke");
  await page.getByRole("button", { name: "Enter" }).click();

  // Catálogo: el selector de historias trae las historias de fixtures/stories/.
  await expect(page.getByRole("heading", { name: "frotzia" })).toBeVisible();
  const select = page.getByRole("combobox", { name: "New game" });
  await expect(select).toBeVisible();
  await expect(select.locator("option")).not.toHaveCount(0);

  // Crear partida: el diálogo de configuración inicial se confirma con los ajustes por
  // defecto y arranca la intro de la historia por defecto (Adventure).
  await page.getByRole("button", { name: "New game" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Confirm" }).click();
  await expect(page.getByText("Welcome to Adventure")).toBeVisible();

  // Un turno: el jugador ve su comando y la salida llega con aviso RAW (sin LLM).
  await page.getByPlaceholder("Type a command").fill("look");
  await page.getByPlaceholder("Type a command").press("Enter");
  await expect(page.locator(".player span", { hasText: /^look$/ })).toBeVisible();
  await expect(page.getByText(/Raw output|Salida cruda/).first()).toBeVisible();
});
