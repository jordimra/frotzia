import { expect, test, type Page } from "@playwright/test";

// Fase 1 (@phase1): login simulado, nueva partida, turnos, edición, /deshacer y streaming.
// Fase 2 (@phase2): tras reiniciar el servidor, la partida sigue y se continúa desde el último save.

async function send(page: Page, text: string): Promise<void> {
  await page.getByPlaceholder("Type a command").fill(text);
  await page.getByPlaceholder("Type a command").press("Enter");
}

function playerLine(page: Page, text: string) {
  return page.locator(".player span", { hasText: new RegExp(`^${text}$`) });
}

test.describe.serial("flujo principal", () => {
  test("@phase1 login, nueva partida, turnos, edición y /deshacer", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("link", { name: "Sign in with Google" }).click();
    await expect(page.getByRole("heading", { name: "frotzia" })).toBeVisible();

    await page.getByRole("button", { name: "New game" }).click();
    // El diálogo de configuración inicial se confirma con los ajustes por defecto.
    await page.getByRole("dialog").getByRole("button", { name: "Confirm" }).click();
    await expect(page.getByText("Welcome to Adventure")).toBeVisible();

    await send(page, "look");
    await expect(playerLine(page, "look")).toBeVisible();
    await expect(
      page.locator(".turn").filter({ hasText: "look" }).locator(".output"),
    ).not.toBeEmpty();

    await send(page, "north");
    await expect(playerLine(page, "north")).toBeVisible();

    // Edición del turno 2 ("north") por "south": advertencia, confirmación y rollback.
    await page
      .locator("li.turn")
      .filter({ hasText: "north" })
      .getByRole("button", { name: "Edit" })
      .click();
    const editForm = page.getByRole("form", { name: "Edit 2" });
    await editForm.getByRole("textbox", { name: "Edit" }).fill("south");
    await editForm.getByRole("button", { name: "Send" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Confirm" }).click();
    await expect(playerLine(page, "south")).toBeVisible();
    await expect(playerLine(page, "north")).toHaveCount(0);

    // /deshacer vuelve al turno anterior: desaparece "south".
    await send(page, "/deshacer");
    await expect(playerLine(page, "south")).toHaveCount(0);
    await expect(playerLine(page, "look")).toBeVisible();

    // Streaming activado: el turno llega y el provisional desaparece.
    await page.getByRole("checkbox", { name: "Stream output" }).check();
    await send(page, "inventory");
    await expect(playerLine(page, "inventory")).toBeVisible();
    await expect(page.locator(".provisional")).toHaveCount(0);
  });

  test("@phase2 tras reiniciar el servidor, la partida sigue y continúa desde el último save", async ({
    page,
  }) => {
    await page.goto("/");
    // Cada test arranca con un navegador limpio: se vuelve a iniciar sesión (login simulado).
    await page.getByRole("link", { name: "Sign in with Google" }).click();
    await expect(page.getByRole("heading", { name: "frotzia" })).toBeVisible();
    // La fila de la partida es el botón que la abre (sin botón "Open" separado).
    await page.locator("ul > li").first().locator("button").first().click();

    await expect(playerLine(page, "look")).toBeVisible();
    await expect(playerLine(page, "inventory")).toBeVisible();

    await send(page, "look");
    await expect(playerLine(page, "look")).toHaveCount(2);
    await expect(page.getByText("Welcome to Adventure")).toBeVisible();
  });

  test("@phase1 un juego distinto de Advent muestra su escena de inicio", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("link", { name: "Sign in with Google" }).click();
    await expect(page.getByRole("heading", { name: "frotzia" })).toBeVisible();

    // El selector de historias trae los tres juegos del catálogo; se elige uno que no sea Advent.
    const select = page.getByRole("combobox", { name: "New game" });
    const options = await select.locator("option").allTextContents();
    const other = options.find((t) => t.trim() !== "Advent");
    expect(other).toBeTruthy();

    await select.selectOption({ label: other! });
    await page.getByRole("button", { name: "New game" }).click();

    // PuebloFantasma arranca en un menú: su entrada de introducción lo salta y muestra la escena.
    // El diálogo de configuración inicial aparece siempre; se confirma con los ajustes por defecto.
    await page.getByRole("dialog").getByRole("button", { name: "Confirm" }).click();

    // La conversación arranca con la salida de la introducción, no con el menú del juego.
    await expect(page.locator(".output").first()).not.toBeEmpty();
    await expect(page.getByText("Iniciar el Juego")).toHaveCount(0);
  });
});
