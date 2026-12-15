"""Playwright UI walkthrough scenarios for OpenPDF Studio tutorial videos (01..06)."""
from __future__ import annotations

import time
from playwright.sync_api import Page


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


def drag_on_sheet(page: Page, x1_rel: float, y1_rel: float, x2_rel: float, y2_rel: float, dwell: float = 1.6) -> None:
    canvas = page.locator(".sheet__canvas").first
    canvas.scroll_into_view_if_needed()
    box = canvas.bounding_box()
    if not box:
        return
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


def open_start_de(page: Page, base_url: str) -> None:
    page.goto(base_url, wait_until="networkidle")
    pause(page, 1.5)
    de_btn = page.locator(".toolbar__locale button", has_text="DE")
    if de_btn.count() > 0:
        glide_click(page, de_btn.first, dwell=1.4)


def run_01(page: Page, base_url: str) -> None:
    """01 - Schnellstart: Dokumente oeffnen & Seiten Pro organisieren."""
    open_start_de(page, base_url)
    pause(page, 2.8)
    contract = page.locator(".startdemos__tile", has_text="Projektvertrag").first
    glide_click(page, contract, dwell=3.0)
    page.locator(".sheet__canvas").first.wait_for(state="visible", timeout=15000)
    pause(page, 2.2)

    thumbs = page.locator(".rail__item")
    if thumbs.count() > 1:
        glide_click(page, thumbs.nth(1), dwell=2.0)

    org_tab = page.locator('[role="tab"]', has_text="Organisieren").first
    glide_click(page, org_tab, dwell=2.5)

    blank_after = page.locator('[aria-label="Leerseite danach"]').first
    if blank_after.is_visible():
        glide_click(page, blank_after, dwell=2.8)

    reverse_btn = page.locator('[aria-label="Seitenreihenfolge umkehren"]').first
    if reverse_btn.is_visible():
        glide_click(page, reverse_btn, dwell=2.8)

    split_btn = page.locator('[aria-label="Dokument teilen"]').first
    if split_btn.is_visible():
        glide_click(page, split_btn, dwell=2.8)
        equal_btn = page.locator("button", has_text="Gleiche Pakete")
        if equal_btn.count() > 0:
            glide_click(page, equal_btn.first, dwell=3.0)
        page.keyboard.press("Escape")
        pause(page, 2.0)


def run_02(page: Page, base_url: str) -> None:
    """02 - Inline-Textbearbeitung, 6-Feld Kopf-/Fusszeilen & Stempel."""
    open_start_de(page, base_url)
    contract = page.locator(".startdemos__tile", has_text="Projektvertrag").first
    glide_click(page, contract, dwell=2.6)
    page.locator(".sheet__canvas").first.wait_for(state="visible", timeout=15000)

    edit_btn = page.locator('[aria-label="Text bearbeiten"]').first
    if edit_btn.is_visible():
        glide_click(page, edit_btn, dwell=2.6)
    blocks = page.locator(".textedit__block, .sheet__textrun, [data-testid='text-edit-block']")
    if blocks.count() > 0:
        glide_click(page, blocks.first, dwell=2.5)
    pause(page, 2.5)

    org_tab = page.locator('[role="tab"]', has_text="Organisieren").first
    glide_click(page, org_tab, dwell=2.0)

    hf_btn = page.locator('[aria-label="Kopf- und Fußzeile"]').first
    glide_click(page, hf_btn, dwell=2.5)
    enable_chk = page.locator('.dialog input[type="checkbox"]').first
    if enable_chk.is_visible():
        glide_click(page, enable_chk, dwell=1.8)
    page_token = page.locator(".dialog button", has_text="<<Page>>")
    if page_token.count() > 0:
        glide_click(page, page_token.first, dwell=2.0)
    date_token = page.locator(".dialog button", has_text="<<Date>>")
    if date_token.count() > 0:
        glide_click(page, date_token.first, dwell=2.0)
    pause(page, 2.2)
    apply_hf = page.locator(".dialog button.btn--primary").first
    glide_click(page, apply_hf, dwell=2.4)

    sign_tab = page.locator('[role="tab"]', has_text="Ausfüllen & Signieren").first
    glide_click(page, sign_tab, dwell=2.6)
    stamp_btn = page.locator('[aria-label*="Geprüft"], button:has-text("Geprüft")').first
    if stamp_btn.is_visible():
        glide_click(page, stamp_btn, dwell=2.8)


def run_03(page: Page, base_url: str) -> None:
    """03 - AcroForm-Builder, Tab-Reihenfolge & Lesezeichen-Editor."""
    open_start_de(page, base_url)
    form_tile = page.locator(".startdemos__tile", has_text="Abnahmeformular").first
    glide_click(page, form_tile, dwell=3.0)
    page.locator(".sheet__canvas").first.wait_for(state="visible", timeout=15000)

    inspector_input = page.locator(".sheet input").nth(3)
    if inspector_input.count() > 0:
        glide_click(page, inspector_input, dwell=1.4)
        inspector_input.fill("Dr. Hannah Richter")
        pause(page, 2.0)

    sign_tab = page.locator('[role="tab"]', has_text="Ausfüllen & Signieren").first
    glide_click(page, sign_tab, dwell=2.2)
    tab_order = page.locator('[aria-label*="Tab-Reihenfolge"]').first
    if tab_order.is_visible():
        glide_click(page, tab_order, dwell=2.8)

    forms_tab = page.locator('.inspector [role="tab"]', has_text="Formulare").first
    if forms_tab.is_visible():
        glide_click(page, forms_tab, dwell=1.4)

    bm_summary = page.locator('.inspector summary', has_text="Lesezeichen").first
    bm_input = page.locator('[aria-label="Lesezeichentitel"]').first
    if bm_summary.is_visible() and not bm_input.is_visible():
        glide_click(page, bm_summary, dwell=1.6)

    if bm_input.is_visible():
        glide_click(page, bm_input, dwell=1.0)
        bm_input.fill("1. Projektuebersicht")
        pause(page, 0.8)
        glide_click(page, page.locator('[aria-label="Lesezeichen hinzufügen"]').first, dwell=2.0)

        glide_click(page, bm_input, dwell=0.8)
        bm_input.fill("1.1 Abnahmekriterien")
        pause(page, 0.8)
        glide_click(page, page.locator('[aria-label="Lesezeichen hinzufügen"]').first, dwell=1.8)

        bm_items = page.locator('.inspector .outline button.outline__link, .inspector .outline__item button')
        if bm_items.count() > 1:
            glide_click(page, bm_items.nth(1), dwell=1.4)
        indent_btn = page.locator('[aria-label="Lesezeichen einrücken"]').first
        if indent_btn.count() > 0 and indent_btn.is_enabled():
            glide_click(page, indent_btn, dwell=2.2)

    rail_bm = page.locator('[role="tab"][aria-label="Lesezeichen"]').first
    glide_click(page, rail_bm, dwell=2.8)
    pause(page, 2.4)


def run_04(page: Page, base_url: str) -> None:
    """04 - Zeichenwerkzeuge, kalibriertes Messen & PDF-Vergleich."""
    open_start_de(page, base_url)
    contract = page.locator(".startdemos__tile", has_text="Projektvertrag").first
    glide_click(page, contract, dwell=2.6)
    page.locator(".sheet__canvas").first.wait_for(state="visible", timeout=15000)

    comment_tab = page.locator('[role="tab"]', has_text="Kommentieren").first
    glide_click(page, comment_tab, dwell=2.2)

    arrow_btn = page.locator('[aria-label="Pfeil"]').first
    if arrow_btn.is_visible():
        glide_click(page, arrow_btn, dwell=1.8)
        drag_on_sheet(page, 0.22, 0.25, 0.56, 0.34, dwell=2.6)

    measure_btn = page.locator('[aria-label="Messen"]').first
    if measure_btn.is_visible():
        glide_click(page, measure_btn, dwell=1.8)
        drag_on_sheet(page, 0.20, 0.45, 0.72, 0.45, dwell=3.0)

    home_tab = page.locator('[role="tab"]', has_text="Start").first
    glide_click(page, home_tab, dwell=1.8)
    compare_btn = page.locator('[aria-label="PDFs vergleichen"]').first
    glide_click(page, compare_btn, dwell=2.6)

    demo_pair = page.locator(".dialog button", has_text="Demo-Paar laden")
    if demo_pair.count() > 0:
        glide_click(page, demo_pair.first, dwell=4.0)
    overlay_btn = page.locator(".dialog button", has_text="Überlagerung")
    if overlay_btn.count() > 0:
        glide_click(page, overlay_btn.first, dwell=3.8)

    words_btn = page.locator(".dialog button", has_text="Wort für Wort")
    if words_btn.count() > 0:
        glide_click(page, words_btn.first, dwell=5.0)
        hit_btn = page.locator(".dialog .compare__hitbtn")
        if hit_btn.count() > 0:
            glide_click(page, hit_btn.first, dwell=8.0)


def run_05(page: Page, base_url: str) -> None:
    """05 - Lokales Offline-OCR & gepruefte Null-Treffer-Schwaerzung."""
    open_start_de(page, base_url)
    ocr_tile = page.locator(".startdemos__tile", has_text="Gescannte Rechnung").first
    glide_click(page, ocr_tile, dwell=3.0)

    ocr_run = page.locator(".dialog button.btn--primary").first
    if ocr_run.is_visible():
        glide_click(page, ocr_run, dwell=6.5)
    pause(page, 3.0)
    page.keyboard.press("Escape")
    pause(page, 1.8)

    sign_tab = page.locator('[role="tab"]', has_text="Ausfüllen & Signieren").first
    glide_click(page, sign_tab, dwell=2.2)
    redact_btn = page.locator('[aria-label*="Schwärz"], button:has-text("Schwärzen")').first
    if redact_btn.is_visible():
        glide_click(page, redact_btn, dwell=2.0)
        drag_on_sheet(page, 0.18, 0.30, 0.65, 0.36, dwell=3.2)

    protect_tab = page.locator('[role="tab"]', has_text="Schützen & Exportieren").first
    glide_click(page, protect_tab, dwell=3.5)


def run_06(page: Page, base_url: str) -> None:
    """06 - PDF/A-Preflight, Verschluesselung, Bilder & sicherer Export."""
    open_start_de(page, base_url)
    contract = page.locator(".startdemos__tile", has_text="Projektvertrag").first
    glide_click(page, contract, dwell=2.6)
    page.locator(".sheet__canvas").first.wait_for(state="visible", timeout=15000)

    protect_tab = page.locator('[role="tab"]', has_text="Schützen & Exportieren").first
    glide_click(page, protect_tab, dwell=2.2)

    export_group = page.locator(".inspector button", has_text="Export")
    if export_group.count() > 0:
        glide_click(page, export_group.first, dwell=2.2)

    pdfa_select = page.locator('[aria-label="Archivmodus (PDF/A)"]').first
    if pdfa_select.is_visible():
        glide_click(page, pdfa_select, dwell=1.4)
        pdfa_select.select_option("pdfa-2b")
        pause(page, 2.8)

    audit_box = page.locator('[data-testid="space-audit"]').first
    if audit_box.count() > 0:
        audit_box.scroll_into_view_if_needed()
        pause(page, 2.6)

    md_btn = page.locator('[aria-label="Text extrahieren (.md)"]').first
    if md_btn.is_visible():
        glide_click(page, md_btn, dwell=2.6)

    help_btn = page.locator('[aria-label="Tastenkürzel"]').first
    glide_click(page, help_btn, dwell=2.5)
    vid_tab = page.locator('[role="tab"]', has_text="Video-Akademie").first
    if vid_tab.is_visible():
        glide_click(page, vid_tab, dwell=3.8)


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
    fn(page, base_url)
    pause(page, 2.0)
