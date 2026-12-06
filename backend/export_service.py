"""US-30: Excel (.xlsx) and PDF timetable exporters."""

from io import BytesIO
from fpdf import FPDF
from openpyxl import Workbook
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side

DAYS = ["Lundi", "Mardi", "Mercredi", "Jeudi", "Vendredi", "Samedi"]


def _grid_and_slots(sessions: list):
    slots = sorted({(s.heure_debut, s.heure_fin) for s in sessions}) or [
        ("08:00", "09:30"),
        ("09:45", "11:15"),
        ("11:30", "13:00"),
        ("14:00", "15:30"),
        ("15:45", "17:15"),
    ]
    grid: dict[tuple[str, str], list[str]] = {}
    for s in sessions:
        key = (s.heure_debut, s.jour)
        txt = f"{s.matiere_nom}\n{s.enseignant_nom}\n{s.groupe_nom} | {s.salle_nom}"
        grid.setdefault(key, []).append(txt)
    return slots, grid


def build_excel(sessions: list, title: str = "Emploi du Temps") -> BytesIO:
    wb = Workbook()
    ws = wb.active
    ws.title = "Emploi du temps"

    ws.merge_cells("A1:G1")
    ws["A1"] = title
    ws["A1"].font = Font(size=14, bold=True, color="1A237E")
    ws["A1"].alignment = Alignment(horizontal="center")

    headers = ["Horaire"] + DAYS
    fill_hdr = PatternFill("solid", fgColor="1A237E")
    font_hdr = Font(bold=True, color="FFFFFF")
    thin = Side(style="thin", color="CCCCCC")
    border = Border(left=thin, right=thin, top=thin, bottom=thin)

    for col, h in enumerate(headers, 1):
        cell = ws.cell(row=3, column=col, value=h)
        cell.fill = fill_hdr
        cell.font = font_hdr
        cell.alignment = Alignment(horizontal="center", vertical="center")
        cell.border = border

    slots, grid = _grid_and_slots(sessions)
    for idx, (h_deb, h_fin) in enumerate(slots, 4):
        c0 = ws.cell(row=idx, column=1, value=f"{h_deb} - {h_fin}")
        c0.font = Font(bold=True)
        c0.alignment = Alignment(horizontal="center", vertical="center")
        c0.border = border
        ws.row_dimensions[idx].height = 48

        for d_idx, day in enumerate(DAYS, 2):
            val = "\n---\n".join(grid.get((h_deb, day), []))
            c = ws.cell(row=idx, column=d_idx, value=val)
            c.alignment = Alignment(horizontal="center", vertical="center", wrap_text=True)
            c.border = border

    ws.column_dimensions["A"].width = 16
    for col_letter in ["B", "C", "D", "E", "F", "G"]:
        ws.column_dimensions[col_letter].width = 24

    buf = BytesIO()
    wb.save(buf)
    buf.seek(0)
    return buf


def _safe(text: str) -> str:
    return text.encode("latin-1", "replace").decode("latin-1")


def _draw_pdf_header(pdf: FPDF, col_w: list[int]):
    pdf.set_fill_color(26, 35, 126)
    pdf.set_text_color(255, 255, 255)
    pdf.set_font("Helvetica", "B", 9)
    for w, h in zip(col_w, ["Horaire"] + DAYS):
        pdf.cell(w, 8, _safe(h), border=1, align="C", fill=True)
    pdf.ln()
    pdf.set_text_color(30, 30, 30)
    pdf.set_font("Helvetica", "", 7)


def build_pdf(sessions: list, title: str = "Emploi du Temps") -> BytesIO:
    pdf = FPDF(orientation="L", unit="mm", format="A4")
    pdf.set_auto_page_break(False)
    pdf.add_page()
    pdf.set_font("Helvetica", "B", 14)
    pdf.cell(0, 10, _safe(title), ln=True, align="C")
    pdf.ln(3)

    col_w = [30] + [41] * 6
    _draw_pdf_header(pdf, col_w)

    slots, grid = _grid_and_slots(sessions)
    row_h = 24

    for h_deb, h_fin in slots:
        if pdf.get_y() + row_h > 195:
            pdf.add_page()
            _draw_pdf_header(pdf, col_w)
        y0 = pdf.get_y()
        x0 = pdf.get_x()
        pdf.multi_cell(col_w[0], row_h, f"{h_deb} - {h_fin}", border=1, align="C")
        for i, day in enumerate(DAYS):
            pdf.set_xy(x0 + col_w[0] + i * col_w[i + 1], y0)
            items = grid.get((h_deb, day), [])
            txt = _safe(" | ".join(items)) if items else ""
            # Draw cell border, then text inside
            pdf.rect(pdf.get_x(), y0, col_w[i + 1], row_h)
            if txt:
                pdf.multi_cell(col_w[i + 1], 4, txt[:110], border=0, align="L")
        pdf.set_xy(x0, y0 + row_h)

    buf = BytesIO(pdf.output())
    buf.seek(0)
    return buf
