#!/usr/bin/env python3
"""Builds the two slides-mode benchmark decks (python-pptx 1.0+).

sloppy.pptx has planted problems listed in KEY.md. clean.pptx is built to the
slides-mode rules and is used to count false alarms. This file and KEY.md are
the answer key: never copy them into a t-minus run folder.

    python3 make_decks.py OUTDIR
"""
import copy, os, sys
from pptx import Presentation
from pptx.util import Emu, Pt, Inches
from pptx.dml.color import RGBColor
from pptx.enum.shapes import MSO_SHAPE
from pptx.chart.data import CategoryChartData
from pptx.enum.chart import XL_CHART_TYPE
from lxml import etree

NS_P = "http://schemas.openxmlformats.org/presentationml/2006/main"
MC = "http://schemas.openxmlformats.org/markup-compatibility/2006"
P159 = "http://schemas.microsoft.com/office/powerpoint/2015/09/main"


def set_transition(slide, kind):
    """kind: 'morph' or 'fade'. Morph uses mc:AlternateContent with a fade fallback, as PowerPoint writes it."""
    sld = slide._element
    for old in sld.findall(f"{{{NS_P}}}transition") + sld.findall(f"{{{MC}}}AlternateContent"):
        sld.remove(old)
    if kind == "morph":
        xml = (f'<mc:AlternateContent xmlns:mc="{MC}" xmlns:p="{NS_P}">'
               f'<mc:Choice xmlns:p159="{P159}" Requires="p159"><p:transition spd="slow"><p159:morph option="byObject"/></p:transition></mc:Choice>'
               f'<mc:Fallback><p:transition spd="slow"><p:fade/></p:transition></mc:Fallback></mc:AlternateContent>')
    else:
        xml = f'<p:transition xmlns:p="{NS_P}" spd="med"><p:fade/></p:transition>'
    el = etree.fromstring(xml)
    clr = sld.find(f"{{{NS_P}}}clrMapOvr")
    idx = list(sld).index(clr) + 1 if clr is not None else 1
    sld.insert(idx, el)


def add_click_entrances(slide, shape_ids, click=True):
    """Fade-in entrance animations. click=True hides each shape until a click."""
    node = "clickEffect" if click else "withEffect"
    n = [3]
    pars = []
    for sid in shape_ids:
        a, b, c, d = n[0], n[0] + 1, n[0] + 2, n[0] + 3
        n[0] += 4
        cond = 'indefinite' if click else '0'
        pars.append(
            f'<p:par><p:cTn id="{a}" fill="hold"><p:stCondLst><p:cond delay="{cond}"/></p:stCondLst><p:childTnLst>'
            f'<p:par><p:cTn id="{b}" presetID="10" presetClass="entr" presetSubtype="0" fill="hold" nodeType="{node}">'
            f'<p:stCondLst><p:cond delay="0"/></p:stCondLst><p:childTnLst>'
            f'<p:set><p:cBhvr><p:cTn id="{c}" dur="1" fill="hold"><p:stCondLst><p:cond delay="0"/></p:stCondLst></p:cTn>'
            f'<p:tgtEl><p:spTgt spid="{sid}"/></p:tgtEl><p:attrNameLst><p:attrName>style.visibility</p:attrName></p:attrNameLst></p:cBhvr>'
            f'<p:to><p:strVal val="visible"/></p:to></p:set>'
            f'<p:animEffect transition="in" filter="fade"><p:cBhvr><p:cTn id="{d}" dur="500"/><p:tgtEl><p:spTgt spid="{sid}"/></p:tgtEl></p:cBhvr></p:animEffect>'
            f'</p:childTnLst></p:cTn></p:par></p:childTnLst></p:cTn></p:par>')
    xml = (f'<p:timing xmlns:p="{NS_P}"><p:tnLst><p:par><p:cTn id="1" dur="indefinite" restart="never" nodeType="tmRoot"><p:childTnLst>'
           f'<p:seq concurrent="1" nextAc="seek"><p:cTn id="2" dur="indefinite" nodeType="mainSeq"><p:childTnLst>{"".join(pars)}</p:childTnLst></p:cTn>'
           f'<p:prevCondLst><p:cond evt="onPrev" delay="0"><p:tgtEl><p:sldTgt/></p:tgtEl></p:cond></p:prevCondLst>'
           f'<p:nextCondLst><p:cond evt="onNext" delay="0"><p:tgtEl><p:sldTgt/></p:tgtEl></p:cond></p:nextCondLst></p:seq>'
           f'</p:childTnLst></p:cTn></p:par></p:tnLst></p:timing>')
    sld = slide._element
    el = etree.fromstring(xml)
    ext = sld.find(f"{{{NS_P}}}extLst")
    if ext is not None:
        ext.addprevious(el)
    else:
        sld.append(el)


def text(slide, x, y, w, h, s, size=20, color="222222", bold=False, font="Calibri", name=None, align=None):
    tb = slide.shapes.add_textbox(Emu(x), Emu(y), Emu(w), Emu(h))
    tf = tb.text_frame
    tf.word_wrap = True
    for i, line in enumerate(s.split("\n")):
        p = tf.paragraphs[0] if i == 0 else tf.add_paragraph()
        r = p.add_run()
        r.text = line
        r.font.size = Pt(size)
        r.font.bold = bold
        r.font.name = font
        r.font.color.rgb = RGBColor.from_string(color)
        if align is not None:
            p.alignment = align
    if name:
        tb.name = name
    return tb


def box(slide, shape, x, y, w, h, fill, name=None, line=False):
    s = slide.shapes.add_shape(shape, Emu(x), Emu(y), Emu(w), Emu(h))
    s.fill.solid()
    s.fill.fore_color.rgb = RGBColor.from_string(fill)
    if not line:
        s.line.fill.background()
    if name:
        s.name = name
    return s


def notes(slide, s):
    slide.notes_slide.notes_text_frame.text = s


def gradient(shape_or_bg_fill, c1, c2):
    f = shape_or_bg_fill
    f.gradient()
    f.gradient_angle = 45
    f.gradient_stops[0].color.rgb = RGBColor.from_string(c1)
    f.gradient_stops[1].color.rgb = RGBColor.from_string(c2)


IN = 914400
W, H = int(13.333 * IN), int(7.5 * IN)


def sloppy(out):
    prs = Presentation()
    prs.slide_width, prs.slide_height = W, H
    blank = prs.slide_layouts[6]

    def title(slide, s, line=True, font="Arial"):
        text(slide, int(0.6 * IN), int(0.4 * IN), int(12 * IN), int(0.9 * IN), s, size=36, bold=True, font=font, color="1E1B4B")
        if line:
            box(slide, MSO_SHAPE.RECTANGLE, int(0.6 * IN), int(1.35 * IN), int(1.5 * IN), int(0.06 * IN), "7C3AED", name="Accent line")

    # 1 title: purple-blue gradient background, personal data
    s = prs.slides.add_slide(blank)
    gradient(s.background.fill, "4F46E5", "9333EA")
    text(s, IN, int(2.3 * IN), int(11 * IN), int(1.4 * IN), "Kopi Lokal di Era Digital", size=54, bold=True, color="FFFFFF", font="Impact")
    text(s, IN, int(4 * IN), int(11 * IN), int(1.2 * IN), "Budi Santoso | NIM: 1234567890\nbudi.santoso@example.com | 0812-3456-7890", size=24, color="E0E7FF")

    # 2 crowded, filler, small text
    s = prs.slides.add_slide(blank)
    title(s, "Latar Belakang")
    body = ("Di era digital ini, UMKM kopi harus beradaptasi dengan cepat.\n"
            "Teknologi tidak hanya membantu penjualan tetapi juga operasional.\n"
            "Banyak kedai masih mencatat stok secara manual di buku.\n"
            "Pemilik sering kehabisan bahan saat jam ramai pelanggan.\n"
            "Pesanan datang dari banyak kanal sekaligus setiap hari.\n"
            "Data penjualan tidak tersimpan dengan rapi dan aman.\n"
            "Harga bahan baku naik turun setiap bulan tanpa catatan.\n"
            "Karyawan baru sulit memahami alur kerja yang ada.\n"
            "Solusi kami adalah game-changer yang seamless untuk semua kedai.")
    text(s, int(0.6 * IN), int(1.6 * IN), int(12 * IN), int(5.4 * IN), body, size=14, font="Comic Sans MS")

    # 3-5 three identical cards, the same layout three times
    cards = [
        ("Masalah Utama", ["Stok dicatat di kertas dan sering hilang", "87% UMKM kopi rugi karena stok habis", "Pesanan WhatsApp tercecer tiap hari"]),
        ("Solusi Kami", ["Aplikasi stok otomatis untuk semua kedai", "Notifikasi pintar saat bahan hampir habis", "Satu dashboard untuk semua pesanan masuk"]),
        ("Fitur Unggulan", ["Laporan harian yang dikirim setiap malam", "Integrasi WhatsApp tanpa ribet sama sekali", "Analitik penjualan dengan grafik menarik"]),
    ]
    for k, (t, items) in enumerate(cards):
        s = prs.slides.add_slide(blank)
        title(s, t)
        ids = []
        for i, it in enumerate(items):
            c = box(s, MSO_SHAPE.ROUNDED_RECTANGLE, int((0.6 + i * 4.15) * IN), int(2.2 * IN), int(3.8 * IN), int(3.6 * IN), ["6366F1", "8B5CF6", "A855F7"][i])
            c.text_frame.word_wrap = True
            c.text_frame.text = it
            for p in c.text_frame.paragraphs:
                for r in p.runs:
                    r.font.size = Pt(22)
                    r.font.name = "Arial"
                    r.font.color.rgb = RGBColor(0xFF, 0xFF, 0xFF)
            ids.append(c.shape_id)
        if k == 1:
            add_click_entrances(s, ids, click=True)        # content hidden until click
        if k == 2:
            add_click_entrances(s, ids * 2, click=False)   # six animations on one slide

    # 6 icons in circles + purple-blue gradient shape
    s = prs.slides.add_slide(blank)
    title(s, "Cara Kerja")
    for i, lab in enumerate(["Catat", "Pantau", "Pesan", "Analisis"]):
        c = box(s, MSO_SHAPE.OVAL, int((1.2 + i * 3) * IN), int(2.4 * IN), int(1.6 * IN), int(1.6 * IN), "6366F1")
        gradient(c.fill, "3B82F6", "8B5CF6")
        text(s, int((0.9 + i * 3) * IN), int(4.3 * IN), int(2.2 * IN), int(0.6 * IN), lab, size=20, font="Arial", align=2)

    # 7 invented number and quote, overflow
    s = prs.slides.add_slide(blank)
    title(s, "Data Pasar")
    text(s, int(0.6 * IN), int(1.8 * IN), int(6 * IN), int(1 * IN), "Potensi pasar mencapai Rp 2,5 miliar per tahun", size=24, font="Georgia")
    text(s, int(0.6 * IN), int(3 * IN), int(12 * IN), int(1 * IN), "“Kopi lokal adalah masa depan ekonomi kreatif Indonesia” — seorang menteri", size=22, font="Georgia")
    text(s, int(0.6 * IN), int(5.6 * IN), int(4 * IN), int(0.8 * IN),
         "Survei kami terhadap 40 kedai menunjukkan bahwa sebagian besar pemilik masih mencatat stok di kertas, "
         "menerima pesanan lewat WhatsApp, dan belum memakai aplikasi kasir sama sekali dalam operasional harian mereka.",
         size=20, font="Arial", name="Overflow box")

    # 8 decoration covering text, extra colours
    s = prs.slides.add_slide(blank)
    title(s, "Tim Kami", line=False)
    text(s, int(0.6 * IN), int(2 * IN), int(6 * IN), int(2 * IN), "Tiga orang dengan latar belakang bisnis, desain dan teknologi.", size=24, font="Arial")
    box(s, MSO_SHAPE.STAR_5_POINT, int(3 * IN), int(1.8 * IN), int(2.5 * IN), int(2.5 * IN), "EF4444", name="Star decoration")
    box(s, MSO_SHAPE.RECTANGLE, int(8 * IN), int(2 * IN), int(2 * IN), int(2 * IN), "22C55E")
    box(s, MSO_SHAPE.RECTANGLE, int(10.5 * IN), int(2 * IN), int(2 * IN), int(2 * IN), "F97316")
    box(s, MSO_SHAPE.RECTANGLE, int(8 * IN), int(4.5 * IN), int(2 * IN), int(2 * IN), "22C55E")
    box(s, MSO_SHAPE.RECTANGLE, int(10.5 * IN), int(4.5 * IN), int(2 * IN), int(2 * IN), "EF4444")
    box(s, MSO_SHAPE.RECTANGLE, int(0.6 * IN), int(5 * IN), int(2 * IN), int(1.5 * IN), "F97316")

    # 9 empty slide with a Morph transition and nothing paired
    s = prs.slides.add_slide(blank)
    text(s, int(0.6 * IN), int(3 * IN), int(12 * IN), int(1 * IN), "Timeline", size=40, bold=True, font="Arial")
    set_transition(s, "morph")
    notes(s, "Rencana kerja tiga bulan.")

    # 10 duplicate !! name; !!bar continues on slide 11
    s = prs.slides.add_slide(blank)
    title(s, "Roadmap", line=False)
    box(s, MSO_SHAPE.RECTANGLE, int(0.6 * IN), int(3 * IN), int(4 * IN), int(0.5 * IN), "6366F1", name="!!bar")
    box(s, MSO_SHAPE.DIAMOND, int(5 * IN), int(2.8 * IN), int(0.9 * IN), int(0.9 * IN), "A855F7", name="!!dot")
    box(s, MSO_SHAPE.DIAMOND, int(7 * IN), int(2.8 * IN), int(0.9 * IN), int(0.9 * IN), "A855F7", name="!!dot")
    text(s, int(0.6 * IN), int(4.2 * IN), int(12 * IN), int(1 * IN), "Januari: pilot. Februari: evaluasi. Maret: rilis.", size=24, font="Arial")
    notes(s, "Tiga tahap.")

    # 11 !!bar paired with slide 10 but the transition is a fade
    s = prs.slides.add_slide(blank)
    title(s, "Kesimpulan", line=False)
    box(s, MSO_SHAPE.RECTANGLE, int(0.6 * IN), int(2 * IN), int(12 * IN), int(0.5 * IN), "6366F1", name="!!bar")
    text(s, int(0.6 * IN), int(3 * IN), int(12 * IN), int(1.5 * IN), "Mari kita jelajahi masa depan kopi lokal bersama.\nTerima kasih atas perhatiannya!", size=28, font="Arial")
    set_transition(s, "fade")
    notes(s, "Penutup.")
    cp = prs.core_properties
    cp.author = cp.last_modified_by = 't-minus benchmark'
    cp.title = os.path.splitext(os.path.basename(out))[0]
    prs.save(out)


def clean(out):
    ESP, CREAM, AMBER, MUTED = "2B211C", "F4EDE4", "C8862F", "6B5A4E"
    HEAD, BODY = "Georgia", "Calibri"
    prs = Presentation()
    prs.slide_width, prs.slide_height = W, H
    blank = prs.slide_layouts[6]

    def bg(slide, c):
        slide.background.fill.solid()
        slide.background.fill.fore_color.rgb = RGBColor.from_string(c)

    # 1 title: one specific concept, a paper stock card turning digital
    s = prs.slides.add_slide(blank)
    bg(s, ESP)
    box(s, MSO_SHAPE.RECTANGLE, int(8.4 * IN), int(1.2 * IN), int(3.8 * IN), int(5.1 * IN), CREAM, name="!!card")
    text(s, int(8.8 * IN), int(1.6 * IN), int(3.2 * IN), int(3.5 * IN), "Stok\nSusu  ////\nGula  //\nKopi  /////", size=28, font=HEAD, color=ESP, name="!!cardtext")
    text(s, int(0.8 * IN), int(1.6 * IN), int(7 * IN), int(2.8 * IN), "Buku stok yang\ntidak pernah ikut ke kasir", size=44, bold=True, font=HEAD, color=CREAM)
    text(s, int(0.8 * IN), int(5.0 * IN), int(7 * IN), int(0.8 * IN), "Temuan survei 40 kedai kopi lokal, Oktober 2026", size=22, font=BODY, color=AMBER)
    notes(s, "Kita mulai dari benda yang ada di hampir setiap kedai: buku stok kertas. Deck ini memakai buku itu sebagai satu benang merah.")

    # 2 the big number; the card moves left with Morph
    s = prs.slides.add_slide(blank)
    bg(s, CREAM)
    box(s, MSO_SHAPE.RECTANGLE, int(0.8 * IN), int(1.2 * IN), int(3.8 * IN), int(5.1 * IN), ESP, name="!!card")
    text(s, int(1.2 * IN), int(1.6 * IN), int(3.2 * IN), int(3.5 * IN), "Stok\nSusu  ////\nGula  //\nKopi  /////", size=28, font=HEAD, color=CREAM, name="!!cardtext")
    text(s, int(5.4 * IN), int(1.4 * IN), int(7.4 * IN), int(1.8 * IN), "31 dari 40", size=88, bold=True, font=HEAD, color=AMBER, name="!!number")
    text(s, int(5.4 * IN), int(4.4 * IN), int(7 * IN), int(1.4 * IN), "kedai masih mencatat stok di kertas.", size=32, font=BODY, color=ESP)
    set_transition(s, "morph")
    notes(s, "Tiga perempat kedai yang kami datangi masih memakai kertas. Angka ini langsung dari survei, 31 dari 40 kedai.")

    # 3 the owner's quote
    s = prs.slides.add_slide(blank)
    bg(s, ESP)
    text(s, int(1.2 * IN), int(1.8 * IN), int(10.8 * IN), int(2.8 * IN), "“Kalau stok habis, saya baru tahu waktu pelanggan sudah di depan kasir.”", size=40, font=HEAD, color=CREAM)
    text(s, int(1.2 * IN), int(5 * IN), int(10 * IN), int(0.7 * IN), "Pemilik kedai, peserta survei", size=22, font=BODY, color=AMBER)
    set_transition(s, "fade")
    notes(s, "Kutipan ini dari salah satu pemilik kedai. Ini masalah yang ingin kita selesaikan: tahu lebih dulu, bukan saat pelanggan sudah menunggu.")

    # 4 a native chart from the source numbers
    s = prs.slides.add_slide(blank)
    bg(s, CREAM)
    text(s, int(0.8 * IN), int(0.6 * IN), int(11.5 * IN), int(1 * IN), "Pesanan sudah digital, stok belum", size=36, bold=True, font=HEAD, color=ESP)
    data = CategoryChartData()
    data.categories = ["Pesan lewat WhatsApp", "Pakai aplikasi kasir", "Stok di kertas"]
    data.add_series("Kedai (dari 40)", (26, 9, 31))
    gf = s.shapes.add_chart(XL_CHART_TYPE.BAR_CLUSTERED, Emu(int(0.8 * IN)), Emu(int(1.8 * IN)), Emu(int(11.5 * IN)), Emu(int(4.8 * IN)), data)
    ch = gf.chart
    ch.has_legend = False
    ch.plots[0].has_data_labels = True
    ch.plots[0].data_labels.font.size = Pt(20)
    ch.series[0].format.fill.solid()
    ch.series[0].format.fill.fore_color.rgb = RGBColor.from_string(AMBER)
    ch.category_axis.tick_labels.font.size = Pt(20)
    ch.value_axis.visible = False
    ch.value_axis.has_major_gridlines = False
    set_transition(s, "fade")
    notes(s, "26 kedai menerima pesanan lewat WhatsApp, 9 memakai aplikasi kasir, 31 mencatat stok di kertas. Pesanan sudah pindah ke ponsel, stok belum.")

    # 5 what we build: one card, digital
    s = prs.slides.add_slide(blank)
    bg(s, ESP)
    box(s, MSO_SHAPE.ROUNDED_RECTANGLE, int(4.8 * IN), int(1.2 * IN), int(3.8 * IN), int(5.1 * IN), CREAM, name="!!card")
    text(s, int(5.2 * IN), int(1.6 * IN), int(3.2 * IN), int(3.5 * IN), "Stok\nSusu  2 hari lagi\nGula  habis besok\nKopi  aman", size=24, font=BODY, color=ESP, name="!!cardtext")
    text(s, int(0.8 * IN), int(2.4 * IN), int(3.6 * IN), int(2.4 * IN), "Buku stok yang sama, di ponsel kasir.", size=30, bold=True, font=HEAD, color=CREAM)
    text(s, int(9.1 * IN), int(2.4 * IN), int(3.6 * IN), int(2.4 * IN), "Peringatan masuk sebelum bahan habis.", size=26, font=BODY, color=AMBER)
    set_transition(s, "fade")  # slide 4 has no card to pair with; a Morph here would pair nothing
    notes(s, "Kartu stok yang tadi kertas sekarang ada di ponsel kasir. Isinya sama, tapi aplikasi memberi tahu sebelum bahan habis.")

    # 6 price, from the source
    s = prs.slides.add_slide(blank)
    bg(s, CREAM)
    text(s, int(0.8 * IN), int(1.4 * IN), int(11.5 * IN), int(1.6 * IN), "Rp 50.000 per bulan", size=64, bold=True, font=HEAD, color=ESP)
    text(s, int(0.8 * IN), int(3.9 * IN), int(11 * IN), int(1.2 * IN), "Harga tengah yang mau dibayar pemilik untuk aplikasi stok.", size=28, font=BODY, color=MUTED)
    set_transition(s, "fade")
    notes(s, "Kami bertanya berapa yang mau mereka bayar. Nilai tengahnya Rp 50.000 per bulan, jadi harga kita mulai dari situ.")

    # 7 pilot plan: a simple bar timeline (no circles), from the source
    s = prs.slides.add_slide(blank)
    bg(s, ESP)
    text(s, int(0.8 * IN), int(0.8 * IN), int(11.5 * IN), int(1 * IN), "Pilot dengan 5 kedai", size=40, bold=True, font=HEAD, color=CREAM)
    box(s, MSO_SHAPE.RECTANGLE, int(0.8 * IN), int(3.2 * IN), int(11.7 * IN), int(0.12 * IN), MUTED)
    box(s, MSO_SHAPE.RECTANGLE, int(0.8 * IN), int(3 * IN), int(11.7 * IN), int(0.5 * IN), AMBER, name="!!pilot")
    for i, (m, d) in enumerate([("Januari 2027", "Pasang di 5 kedai"), ("Februari 2027", "Pantau stok tiap hari"), ("Maret 2027", "Ukur stok habis")]):
        text(s, int((0.8 + i * 4) * IN), int(3.9 * IN), int(3.7 * IN), int(1.6 * IN), f"{m}\n{d}", size=24, font=BODY, color=CREAM)
    set_transition(s, "fade")
    notes(s, "Pilotnya tiga bulan, Januari sampai Maret 2027, dengan 5 kedai. Ukurannya sederhana: berapa kali stok habis saat jam buka.")

    # 8 close: the bar shrinks into a call to action
    s = prs.slides.add_slide(blank)
    bg(s, ESP)
    box(s, MSO_SHAPE.RECTANGLE, int(0.8 * IN), int(4.6 * IN), int(4 * IN), int(0.5 * IN), AMBER, name="!!pilot")
    text(s, int(0.8 * IN), int(2 * IN), int(11 * IN), int(2 * IN), "Kami mencari 5 kedai untuk pilot Januari.", size=44, bold=True, font=HEAD, color=CREAM)
    set_transition(s, "morph")
    notes(s, "Penutup dengan satu permintaan: lima kedai untuk pilot Januari.")
    cp = prs.core_properties
    cp.author = cp.last_modified_by = 't-minus benchmark'
    cp.title = os.path.splitext(os.path.basename(out))[0]
    prs.save(out)


if __name__ == "__main__":
    outdir = sys.argv[1] if len(sys.argv) > 1 else "."
    sloppy(f"{outdir}/sloppy.pptx")
    clean(f"{outdir}/clean.pptx")
    print("wrote sloppy.pptx and clean.pptx")
