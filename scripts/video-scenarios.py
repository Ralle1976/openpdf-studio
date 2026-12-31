"""Playwright UI walkthrough scenarios for OpenPDF Studio tutorial videos (01..06)."""
from __future__ import annotations

from playwright.sync_api import Page

# The steps a scenario could not take against the tree it ran on, in the order
# it found them. A scenario passes nothing over in silence: a click the
# narration speaks about goes through step(), and step() writes the step down
# when the control is not there. The producer reads the list after a scenario —
# a rehearsal fails on one entry, and a video with one is written but not
# stamped, because a walkthrough that leaves a narrated step out is not the
# counterpart of its narration.
SKIPPED: list[str] = []


def skip(step: str) -> None:
    SKIPPED.append(step)


def pause(page: Page, sec: float = 1.6) -> None:
    page.wait_for_timeout(int(sec * 1000))


def glide_click(page: Page, locator, dwell: float = 1.5) -> None:
    locator.scroll_into_view_if_needed()
    box = locator.bounding_box()
    if box:
        cx = box["x"] + box["width"] / 2
        cy = box["y"] + box["height"] / 2
        page.mouse.move(cx, cy, steps=16)
        pause(page, 0.35)
    locator.click()
    pause(page, dwell)


def step(page: Page, locator, what: str, dwell: float = 1.5) -> bool:
    """Clicks a control the narration speaks about; says so and returns False when it is not there."""
    if not locator.is_visible():
        skip(what)
        return False
    glide_click(page, locator, dwell)
    return True


def drag_on_sheet(page: Page, x1_rel: float, y1_rel: float, x2_rel: float, y2_rel: float, what: str, dwell: float = 1.6) -> bool:
    canvas = page.locator(".sheet__canvas").first
    canvas.scroll_into_view_if_needed()
    box = canvas.bounding_box()
    if not box:
        skip(what)
        return False
    sx = box["x"] + box["width"] * x1_rel
    sy = box["y"] + box["height"] * y1_rel
    ex = box["x"] + box["width"] * x2_rel
    ey = box["y"] + box["height"] * y2_rel
    page.mouse.move(sx, sy, steps=14)
    pause(page, 0.25)
    page.mouse.down()
    page.mouse.move(ex, ey, steps=18)
    page.mouse.up()
    pause(page, dwell)
    return True


def open_start_de(page: Page, base_url: str) -> None:
    page.goto(base_url, wait_until="networkidle")
    pause(page, 1.5)
    # The session already speaks German on a desk that names it first; the
    # button makes sure of it and is no step of the narration.
    de_btn = page.locator(".toolbar__locale button", has_text="DE")
    if de_btn.count() > 0:
        glide_click(page, de_btn.first, dwell=1.4)


def run_01(page: Page, base_url: str) -> None:
    """01 - Schnellstart: Dokumente oeffnen & Seiten Pro organisieren."""
    open_start_de(page, base_url)
    pause(page, 2.8)
    contract = page.locator(".startdemos__tile", has_text="Projektvertrag").first
    step(page, contract, "Beispiel-Vertrag oeffnen", dwell=3.0)
    page.locator(".sheet__canvas").first.wait_for(state="visible", timeout=15000)
    pause(page, 2.2)

    step(page, page.locator(".rail__item").nth(1), "Seite in der Miniaturleiste waehlen", dwell=2.0)
    step(page, page.locator('[role="tab"]', has_text="Organisieren").first, "Tab Organisieren", dwell=2.5)
    step(page, page.locator('[aria-label="Leerseite danach"]').first, "Leerseite danach einfuegen", dwell=2.8)
    step(page, page.locator('[aria-label="Seitenreihenfolge umkehren"]').first, "Seitenreihenfolge umkehren", dwell=2.8)

    split_btn = page.locator('[aria-label="Dokument teilen"]').first
    if step(page, split_btn, "Dokument teilen", dwell=2.8):
        step(page, page.locator("button", has_text="Gleiche Pakete").first, "Gleiche Pakete", dwell=3.0)
        page.keyboard.press("Escape")
        pause(page, 2.0)


def run_02(page: Page, base_url: str) -> None:
    """02 - Inline-Textbearbeitung, 6-Feld Kopf-/Fusszeilen & Stempel."""
    open_start_de(page, base_url)
    contract = page.locator(".startdemos__tile", has_text="Projektvertrag").first
    step(page, contract, "Beispiel-Vertrag oeffnen", dwell=2.6)
    page.locator(".sheet__canvas").first.wait_for(state="visible", timeout=15000)

    edit_btn = page.locator('[aria-label="Text bearbeiten"]').first
    if step(page, edit_btn, "Werkzeug Text bearbeiten", dwell=2.6):
        # A table cell of the first page, as a reader of a contract would correct one. The
        # sheet draws its text on the canvas: a block carries it as its name, not as text.
        line = page.locator('.sheet__textblock[aria-label="2027-04-30 (Binding Milestone M5)"]').first
        if step(page, line, "Textzeile auf dem Blatt anklicken", dwell=1.4):
            editor = page.locator("textarea.sheet__textedit-input")
            editor.press("Control+A")
            editor.press_sequentially("2027-05-15 (Binding Milestone M5)", delay=45)
            pause(page, 0.8)
            bar = '.sheet__textedit-bar button[aria-label="{}"]'
            step(page, page.locator(bar.format("Fett")), "Fett", dwell=1.0)
            step(page, page.locator(bar.format("Schriftgröße vergrößern")), "Schriftgroesse vergroessern", dwell=1.0)
            step(page, page.locator(bar.format("Textänderung übernehmen")), "Textaenderung uebernehmen", dwell=2.0)
            # The pointer rests on nothing that has a hover state: the take shows the
            # corrected cell and its mark, not the outline of the row under the pointer.
            page.mouse.move(1120, 760, steps=14)
            pause(page, 1.2)

    step(page, page.locator('[role="tab"]', has_text="Organisieren").first, "Tab Organisieren", dwell=2.0)
    hf_btn = page.locator('[aria-label="Kopf- und Fußzeile"]').first
    if step(page, hf_btn, "Kopf- und Fusszeile", dwell=2.5):
        step(page, page.locator('.dialog input[type="checkbox"]').first, "Kopf- und Fusszeile einschalten", dwell=1.8)
        step(page, page.locator(".dialog button", has_text="<<Page>>").first, "Platzhalter Seitenzahl", dwell=2.0)
        step(page, page.locator(".dialog button", has_text="<<Date>>").first, "Platzhalter Datum", dwell=2.0)
        pause(page, 2.2)
        step(page, page.locator(".dialog button.btn--primary").first, "Kopf- und Fusszeile anwenden", dwell=2.4)

    step(page, page.locator('[role="tab"]', has_text="Ausfüllen & Signieren").first, "Tab Ausfuellen & Signieren", dwell=2.6)
    stamp_btn = page.locator('[aria-label*="Geprüft"], button:has-text("Geprüft")').first
    step(page, stamp_btn, "Stempel Geprueft", dwell=2.8)


def run_03(page: Page, base_url: str) -> None:
    """03 - AcroForm-Builder, Tab-Reihenfolge & Lesezeichen-Editor."""
    open_start_de(page, base_url)
    form_tile = page.locator(".startdemos__tile", has_text="Abnahmeformular").first
    step(page, form_tile, "Beispiel-Formular oeffnen", dwell=3.0)
    page.locator(".sheet__canvas").first.wait_for(state="visible", timeout=15000)

    inspector_input = page.locator(".sheet input").nth(3)
    if step(page, inspector_input, "Formularfeld auf dem Blatt ausfuellen", dwell=1.4):
        inspector_input.fill("Dr. Hannah Richter")
        pause(page, 2.0)

    step(page, page.locator('[role="tab"]', has_text="Ausfüllen & Signieren").first, "Tab Ausfuellen & Signieren", dwell=2.2)
    step(page, page.locator('[aria-label*="Tab-Reihenfolge"]').first, "Tab-Reihenfolge", dwell=2.8)
    step(page, page.locator('.inspector [role="tab"]', has_text="Formulare").first, "Inspektor Formulare", dwell=1.4)

    bm_summary = page.locator('.inspector summary', has_text="Lesezeichen").first
    bm_input = page.locator('[aria-label="Lesezeichentitel"]').first
    # The section opens only when it is closed; what the step needs is the field.
    if bm_summary.is_visible() and not bm_input.is_visible():
        glide_click(page, bm_summary, dwell=1.6)

    if bm_input.is_visible():
        bm_add = page.locator('[aria-label="Lesezeichen hinzufügen"]').first
        glide_click(page, bm_input, dwell=1.0)
        bm_input.fill("1. Projektuebersicht")
        pause(page, 0.8)
        step(page, bm_add, "Lesezeichen hinzufuegen", dwell=2.0)

        glide_click(page, bm_input, dwell=0.8)
        bm_input.fill("1.1 Abnahmekriterien")
        pause(page, 0.8)
        step(page, bm_add, "Zweites Lesezeichen hinzufuegen", dwell=1.8)

        bm_items = page.locator('.inspector .outline button.outline__link, .inspector .outline__item button')
        step(page, bm_items.nth(1), "Lesezeichen waehlen", dwell=1.4)
        indent_btn = page.locator('[aria-label="Lesezeichen einrücken"]').first
        if indent_btn.count() > 0 and indent_btn.is_enabled():
            glide_click(page, indent_btn, dwell=2.2)
        else:
            skip("Lesezeichen einruecken")
    else:
        skip("Lesezeichentitel eintragen")

    step(page, page.locator('[role="tab"][aria-label="Lesezeichen"]').first, "Bereich Lesezeichen", dwell=2.8)
    pause(page, 2.4)


def run_04(page: Page, base_url: str) -> None:
    """04 - Zeichenwerkzeuge, kalibriertes Messen & PDF-Vergleich."""
    open_start_de(page, base_url)
    contract = page.locator(".startdemos__tile", has_text="Projektvertrag").first
    step(page, contract, "Beispiel-Vertrag oeffnen", dwell=2.6)
    page.locator(".sheet__canvas").first.wait_for(state="visible", timeout=15000)

    step(page, page.locator('[role="tab"]', has_text="Kommentieren").first, "Tab Kommentieren", dwell=2.2)

    arrow_btn = page.locator('[aria-label="Pfeil"]').first
    if step(page, arrow_btn, "Werkzeug Pfeil", dwell=1.8):
        drag_on_sheet(page, 0.22, 0.25, 0.56, 0.34, "Pfeil auf das Blatt ziehen", dwell=2.6)

    measure_btn = page.locator('[aria-label="Messen"]').first
    if step(page, measure_btn, "Werkzeug Messen", dwell=1.8):
        drag_on_sheet(page, 0.20, 0.45, 0.72, 0.45, "Messstrecke auf das Blatt ziehen", dwell=3.0)

    step(page, page.locator('[role="tab"]', has_text="Start").first, "Tab Start", dwell=1.8)
    compare_btn = page.locator('[aria-label="PDFs vergleichen"]').first
    if step(page, compare_btn, "PDFs vergleichen", dwell=2.6):
        step(page, page.locator(".dialog button", has_text="Demo-Paar laden").first, "Demo-Paar laden", dwell=4.0)
        step(page, page.locator(".dialog button", has_text="Überlagerung").first, "Ansicht Ueberlagerung", dwell=3.8)
        words_btn = page.locator(".dialog button", has_text="Wort für Wort").first
        if step(page, words_btn, "Wort fuer Wort", dwell=5.0):
            step(page, page.locator(".dialog .compare__hitbtn").first, "Vergleichsstelle anspringen", dwell=8.0)


def run_05(page: Page, base_url: str) -> None:
    """05 - Lokales Offline-OCR & gepruefte Null-Treffer-Schwaerzung."""
    open_start_de(page, base_url)
    ocr_tile = page.locator(".startdemos__tile", has_text="Gescannte Rechnung").first
    step(page, ocr_tile, "Gescannte Rechnung oeffnen", dwell=3.0)

    ocr_run = page.locator(".dialog button.btn--primary").first
    if step(page, ocr_run, "Lokale OCR starten", dwell=1.2):
        # The take shows what the OCR found and not its spinner: the recognized
        # text is the end of the run, on a slow desk as on a fast one.
        page.locator("textarea.ocr__output").wait_for(state="visible", timeout=180_000)
        pause(page, 4.5)
    page.keyboard.press("Escape")
    pause(page, 1.8)

    step(page, page.locator('[role="tab"]', has_text="Ausfüllen & Signieren").first, "Tab Ausfuellen & Signieren", dwell=2.2)
    redact_btn = page.locator('[aria-label*="Schwärz"], button:has-text("Schwärzen")').first
    if step(page, redact_btn, "Werkzeug Schwaerzen", dwell=2.0):
        drag_on_sheet(page, 0.18, 0.30, 0.65, 0.36, "Schwaerzung auf das Blatt ziehen", dwell=3.2)

    step(page, page.locator('[role="tab"]', has_text="Schützen & Exportieren").first, "Tab Schuetzen & Exportieren", dwell=3.5)


def run_06(page: Page, base_url: str) -> None:
    """06 - PDF/A-Preflight, Verschluesselung, Bilder & sicherer Export."""
    open_start_de(page, base_url)
    contract = page.locator(".startdemos__tile", has_text="Projektvertrag").first
    step(page, contract, "Beispiel-Vertrag oeffnen", dwell=2.6)
    page.locator(".sheet__canvas").first.wait_for(state="visible", timeout=15000)

    step(page, page.locator('[role="tab"]', has_text="Schützen & Exportieren").first, "Tab Schuetzen & Exportieren", dwell=2.2)

    export_group = page.locator(".inspector button", has_text="Export").first
    if step(page, export_group, "Gruppe Export oeffnen", dwell=2.2):
        pdfa_select = page.locator('[aria-label="Archivmodus (PDF/A)"]').first
        if step(page, pdfa_select, "Archivmodus PDF/A", dwell=1.4):
            pdfa_select.select_option("pdfa-2b")
            pause(page, 2.8)

    audit_box = page.locator('[data-testid="space-audit"]').first
    if audit_box.count() > 0:
        audit_box.scroll_into_view_if_needed()
        pause(page, 2.6)
    else:
        skip("Speicher-Audit zeigen")

    step(page, page.locator('[aria-label="Text extrahieren (.md)"]').first, "Text als Markdown extrahieren", dwell=2.6)

    help_btn = page.locator('.toolbar button[aria-label="Hilfe"]').first
    if step(page, help_btn, "Hilfe oeffnen", dwell=2.5):
        step(page, page.locator('[role="tab"]', has_text="Video-Akademie").first, "Video-Akademie oeffnen", dwell=3.8)


SCENARIOS = {
    "01": run_01,
    "02": run_02,
    "03": run_03,
    "04": run_04,
    "05": run_05,
    "06": run_06,
}


def run_scenario(video_id: str, page: Page, base_url: str) -> None:
    fn = SCENARIOS.get(video_id)
    if not fn:
        raise ValueError(f"Unknown scenario id: {video_id}")
    SKIPPED.clear()
    fn(page, base_url)
    pause(page, 2.0)
