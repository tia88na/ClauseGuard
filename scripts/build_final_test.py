"""Builds the independent ClauseGuard final test set (Turkish, synthetic).

Writes:
  data/final_test/contracts/<dataset_id>.txt
  data/final_test/processed/<dataset_id>.json   (via Cihan's data.py)
  data/labels/final_test_labels.jsonl           (same schema as demo_risk_draft.jsonl)

Usage: python scripts/build_final_test.py
Labels: R = risky (with category), H = hard negative (risk topic but balanced), N = neutral.
"""
import json
import sys
from pathlib import Path

CONTRACTS = [
    {
        "dataset_id": "isyeri_kira_01", "type": "işyeri kira", "perspective": "kiracı",
        "title": "İşyeri Kira Sözleşmesi",
        "clauses": [
            ("Taraflar", "Bu eğitim örneğinde Kiraya Veren C ile Kiracı D, örnek bir dükkânın kiralanması için anlaşmıştır. Gerçek kişi veya adres bilgisi içermez.", "N", None),
            ("Kiralanan yer ve kullanım amacı", "Kiralanan yer, zemin kattaki 60 metrekarelik dükkândır ve yalnızca kırtasiye satışı amacıyla kullanılacaktır.", "N", None),
            ("Kira bedeli ve artış", "Kira bedeli her yıl, bir önceki yılın on iki aylık TÜFE ortalaması oranında artırılır. Bu oranı aşan bir artış ancak iki tarafın yazılı anlaşmasıyla yapılabilir.", "H", None),
            ("Ortak giderler", "Kiraya veren, ortak alan giderlerinin paylaşım yöntemini ve kiracıya düşen payı gerekli gördüğü zamanlarda yeniden belirler. Yeni pay, kiracıya bildirildiği tarihten itibaren herhangi bir üst sınır olmaksızın uygulanır.", "R", "unilateral_change"),
            ("Sözleşmenin sona ermesi", "Kiraya veren, üç ay önceden bildirmek kaydıyla sözleşmeyi gerekçe göstermeden feshedebilir. Kiracı ise sözleşme süresi dolmadan hiçbir gerekçeyle sözleşmeden çıkamaz; çıkması hâlinde kalan sürenin tamamının kirasını peşin öder.", "R", "asymmetric_termination"),
            ("Bakım ve onarım", "Kiracı, kendi kusuru veya çalışanlarının kusuru ile verdiği zararlardan sorumludur. Olağan kullanımdan doğan yıpranma ile binanın yapısal onarımları kiraya verene aittir.", "H", None),
            ("Depozito", "Depozito, sözleşme sonunda tespit edilen hasarlar ve ödenmemiş borçlar düşüldükten sonra otuz gün içinde kiracıya iade edilir. Kesintiler yazılı bir dökümle bildirilir.", "H", None),
            ("Ayıplar", "Kiracı, kiralanan yerin ayıplarından doğan tüm talep ve itiraz haklarından, ayıp sözleşmeden sonra ortaya çıksa dahi, şimdiden feragat eder.", "R", "blanket_waiver"),
            ("Uyuşmazlık", "Bu sözleşmeden doğan uyuşmazlıklarda İstanbul mahkemeleri yetkilidir.", "N", None),
        ],
    },
    {
        "dataset_id": "arac_kiralama_01", "type": "araç kiralama", "perspective": "kiracı",
        "title": "Araç Kiralama Sözleşmesi",
        "clauses": [
            ("Taraflar", "Bu eğitim örneğinde Kiralama Şirketi E ile Kiracı F, örnek bir otomobilin kısa süreli kiralanması için anlaşmıştır.", "N", None),
            ("Araç ve teslim", "Araç, kilometre ve yakıt durumu teslim formuna yazılarak teslim edilir. Teslim formu iki tarafça imzalanır.", "N", None),
            ("Kiralama bedeli", "Günlük kiralama bedeli sözleşme ekinde belirtilmiştir ve kiralama başlangıcında ödenir.", "N", None),
            ("Lastik ve cam hasarları", "Lastik ve cam hasarlarında kiracı, kendi kusuru varsa onarım bedelini fatura karşılığında öder. Bu bedel her durumda 5.000 TL'yi aşamaz.", "H", None),
            ("Diğer hasarlar", "Kiracı, kiralama süresi içinde araçta meydana gelen her türlü hasar, değer kaybı ve aracın çalışamadığı günlerin kazanç kaybından, hasarın sebebi ve kusur durumu araştırılmaksızın, tutar sınırı olmaksızın sorumludur.", "R", "unlimited_liability"),
            ("Gecikmeli iade", "Araç kararlaştırılan saatten 15 dakika sonra iade edilirse, gecikmenin süresine bakılmaksızın üç günlük kira bedeli tutarında ceza ödenir. Bu ceza için bir üst sınır uygulanmaz.", "R", "disproportionate_penalty"),
            ("Trafik cezaları", "Kiralama süresinde araçla işlenen trafik cezaları, ceza tutanağının kiracıya iletilmesi şartıyla kiracı tarafından ödenir. Kiralama süresi dışındaki cezalar kiralama şirketine aittir.", "H", None),
            ("Erken iade", "Kiracı aracı erken iade ederse kullanılmayan günlerin bedeli, bir günlük bedel düşüldükten sonra yedi gün içinde iade edilir.", "H", None),
            ("Konum ve kişisel veriler", "Kiralama şirketi, araçtaki takip cihazı ve kiracının araca bağladığı telefon üzerinden konum, rehber ve mesaj verilerine kiralama süresince ve sonrasında süresiz olarak erişebilir.", "R", "unrestricted_access"),
        ],
    },
    {
        "dataset_id": "freelance_tasarim_01", "type": "freelance hizmet", "perspective": "tasarımcı",
        "title": "Serbest Tasarım Hizmet Sözleşmesi",
        "clauses": [
            ("Taraflar", "Bu eğitim örneğinde Müşteri G ile serbest çalışan Tasarımcı H, örnek bir tasarım işi için anlaşmıştır.", "N", None),
            ("İşin konusu", "Tasarımcı, müşteri için logo ve kurumsal kimlik setini hazırlayacaktır.", "N", None),
            ("Teslim takvimi", "İlk taslaklar imzadan itibaren on gün içinde, nihai dosyalar müşterinin onayından itibaren beş gün içinde teslim edilir.", "N", None),
            ("Ücret ve ödeme", "Ücret, müşterinin kendi iç onay süreçleri tamamlandıktan sonra ödenir. Bu süreçlerin tamamlanması için herhangi bir süre öngörülmemiştir.", "R", "open_ended_payment"),
            ("Değişiklik talepleri", "Müşteri, proje süresince ve teslimden sonra talep ettiği tüm değişikliklerin ve ek uyarlamaların, sayısı ve kapsamı ne olursa olsun, sözleşme bedeline dahil olduğunu kabul eder.", "R", "unbounded_scope"),
            ("Teslim edilen tasarımların hakları", "Ücretin tamamı ödendiğinde, bu proje için teslim edilen nihai tasarımların kullanım hakları müşteriye devredilir. Tasarımcı, işi kendi portföyünde gösterebilir.", "H", None),
            ("Önceki çalışmalar", "Tasarımcı, bu sözleşmeden önce veya sözleşme süresince başka müşteriler için ürettiği taslak, çizim ve şablonlar dahil bütün çalışmalarının haklarını da müşteriye devreder.", "R", "broad_ip_transfer"),
            ("Gizlilik", "Taraflar proje bilgilerini gizli tutar. Yasal bir zorunluluk veya mahkeme kararı gereği yapılan açıklamalar bu yükümlülüğün istisnasıdır.", "H", None),
            ("Fesih", "Her iki taraf da on beş gün önceden yazılı bildirimle sözleşmeyi feshedebilir. Fesih tarihine kadar yapılan işin bedeli ödenir.", "H", None),
            ("Uyuşmazlık", "Bu sözleşmeden doğan uyuşmazlıklarda Ankara mahkemeleri yetkilidir.", "N", None),
        ],
    },
    {
        "dataset_id": "yazilim_abonelik_01", "type": "yazılım aboneliği", "perspective": "abone",
        "title": "Yazılım Abonelik Sözleşmesi",
        "clauses": [
            ("Taraflar", "Bu eğitim örneğinde Sağlayıcı I ile küçük işletme olan Abone J, örnek bir muhasebe yazılımı aboneliği için anlaşmıştır.", "N", None),
            ("Hizmetin tanımı", "Sağlayıcı, aboneye çevrim içi muhasebe yazılımına erişim ve bulut depolama hizmeti sunar.", "N", None),
            ("Ücretler", "Sağlayıcı, abonelik ücretlerini ve paket içeriklerini web sitesinde yayımlayarak dilediği zaman güncelleyebilir. Güncelleme yayım tarihinde yürürlüğe girer ve aboneye ayrıca bildirim yapılmaz.", "R", "unilateral_change"),
            ("Hizmet seviyesi", "Sağlayıcı aylık %99,5 erişilebilirlik taahhüt eder. Bu oranın altında kalınan aylarda abone, aylık ücretin %10'u oranında hizmet kredisi alır.", "H", None),
            ("Sorumluluğun sınırı", "Sağlayıcının bu sözleşmeden doğan toplam sorumluluğu, son on iki ayda ödenen abonelik bedeli ile sınırlıdır. Kast ve ağır ihmal hâlleri bu sınırın dışındadır.", "R", "blanket_waiver"),
            ("İptal ve ödenmiş ücretler", "Abonelik hangi sebeple sona ererse ersin, peşin ödenmiş kalan dönem ücreti iade edilmez. Abonenin verileri, dışa aktarma imkânı verilmeden sona erme tarihinde silinir.", "R", "unconditional_forfeiture"),
            ("Otomatik yenileme", "Abonelik yıllık olarak otomatik yenilenir. Abone, yenileme tarihinden en az otuz gün önce panelden iptal ederek yenilemeyi durdurabilir; sağlayıcı yenilemeden kırk beş gün önce e-posta ile hatırlatma gönderir.", "H", None),
            ("Aboneliğin sonlandırılması", "Sağlayıcı aboneliği herhangi bir zamanda gerekçe göstermeden sonlandırabilir. Abone ise yıllık taahhüt süresi dolmadan aboneliği sonlandıramaz ve kalan aylar için ödemeye devam eder.", "R", "asymmetric_termination"),
            ("Uygulanacak hukuk", "Bu sözleşmeye Türk hukuku uygulanır.", "N", None),
        ],
    },
    {
        "dataset_id": "egitim_kurs_01", "type": "eğitim kursu", "perspective": "katılımcı",
        "title": "Eğitim Kursu Katılım Sözleşmesi",
        "clauses": [
            ("Taraflar", "Bu eğitim örneğinde Eğitim Kurumu K ile Katılımcı L, örnek bir yazılım kursuna katılım için anlaşmıştır.", "N", None),
            ("Program", "Kurs on iki hafta sürer ve haftada iki ders olarak çevrim içi yapılır.", "N", None),
            ("Ücret ve taksitler", "Kurs ücreti üç eşit taksitte, her ayın ilk haftasında ödenir. Taksit tutarları sözleşme süresince değiştirilemez.", "H", None),
            ("Vazgeçme ve iade", "Katılımcı kurs başlamadan önce vazgeçse veya kurum dersleri hiç yapamasa dahi, ödenen ücretin hiçbir kısmı iade edilmez.", "R", "unconditional_forfeiture"),
            ("Kurs materyalleri", "Kurs materyalleri yalnızca katılımcının kişisel kullanımı içindir ve üçüncü kişilerle paylaşılamaz.", "H", None),
            ("Faaliyet kısıtı", "Katılımcı, kurs bitiminden sonra beş yıl boyunca Türkiye'nin herhangi bir yerinde, kursta işlenen veya işlenmeyen konularda ücretli ya da ücretsiz eğitim veremez ve bu alanda faaliyet gösteren hiçbir kurumda çalışamaz.", "R", "overbroad_noncompete"),
            ("Bilgi paylaşımı", "Katılımcı, kurumla ilgili hiçbir bilgiyi, resmî makamların veya mahkemenin talebi hâlinde dahi, kurumun yazılı izni olmadan açıklayamaz.", "R", "mandatory_disclosure_block"),
            ("Devam zorunluluğu", "Toplam derslerin yüzde yirmisinden fazlasına katılmayan katılımcıya sertifika verilmez. Kaçırılan derslerin kayıtları platformda izlenebilir.", "H", None),
            ("Uyuşmazlık", "Bu sözleşmeden doğan uyuşmazlıklarda İzmir mahkemeleri yetkilidir.", "N", None),
        ],
    },
    {
        "dataset_id": "etkinlik_org_01", "type": "etkinlik organizasyonu", "perspective": "müşteri",
        "title": "Etkinlik Organizasyon Sözleşmesi",
        "clauses": [
            ("Taraflar", "Bu eğitim örneğinde Organizatör M ile Müşteri N, örnek bir şirket yemeğinin düzenlenmesi için anlaşmıştır.", "N", None),
            ("Etkinlik bilgileri", "Etkinlik yüz kişilik bir akşam yemeği olarak sözleşme ekinde belirtilen tarihte yapılacaktır.", "N", None),
            ("Ücret ve ödeme", "Toplam bedelin yüzde otuzu imzada, kalanı etkinlikten bir hafta önce ödenir. Toplam bedel sözleşmede belirtilen tutardır.", "H", None),
            ("Program değişiklikleri", "Organizatör; mekânı, menüyü ve program içeriğini gerekli gördüğü durumlarda müşterinin onayını almadan değiştirebilir. Bu değişiklikler bedelde indirim talebi doğurmaz.", "R", "unilateral_change"),
            ("Müşterinin iptali", "Müşteri, etkinlik tarihinden ne kadar önce olursa olsun iptal ederse, toplam bedelin üç katı tutarında cezai şart öder.", "R", "disproportionate_penalty"),
            ("Mücbir sebep", "Doğal afet, salgın veya resmî yasak nedeniyle etkinlik yapılamazsa taraflar yeni bir tarih üzerinde anlaşır. Anlaşılamazsa belgelenmiş masraflar düşülerek kalan bedel iade edilir.", "H", None),
            ("Mekândaki zararlar", "Müşteri, etkinlik süresince mekânda oluşan her türlü zarardan, zararı kimin verdiği ve kusur bulunup bulunmadığına bakılmaksızın, tutar sınırı olmaksızın sorumludur.", "R", "unlimited_liability"),
            ("Fotoğraf kullanımı", "Organizatör, etkinlikte çekilen fotoğrafları ancak müşterinin yazılı onayıyla tanıtım amacıyla kullanabilir.", "H", None),
            ("Ek hizmetler", "Sözleşmede yer almayan ek hizmetler, ancak fiyatı önceden yazılı olarak kabul edilirse sağlanır ve faturalanır.", "H", None),
            ("Uyuşmazlık", "Bu sözleşmeden doğan uyuşmazlıklarda İstanbul mahkemeleri yetkilidir.", "N", None),
        ],
    },
]


# Clauses whose label was changed or discussed in the human review (dataset_id, clause number).
REVIEW_NOTES = {
    ("yazilim_abonelik_01", 5): (
        "Changed from not risky to risky in review: the provider caps its total liability at "
        "12 months of fees, so if the subscriber's accounting data is lost the compensation stays "
        "limited. Borderline clause; kept as risky."
    ),
    ("yazilim_abonelik_01", 7): (
        "Discussed in review: auto-renewal kept as not risky because the subscriber can cancel "
        "30 days before renewal and gets a reminder 45 days before."
    ),
}


def contract_text(c):
    lines = [c["title"], "", "Kurgusal eğitim örneği. Gerçek işlem için hazırlanmış sözleşme değildir.", ""]
    for i, (heading, body, _, _) in enumerate(c["clauses"], start=1):
        lines += [f"Madde {i} - {heading}", body, ""]
    return "\n".join(lines).rstrip() + "\n"


def main():
    root = Path(__file__).resolve().parent.parent
    sys.path.insert(0, str(root))
    from data import process_document

    contracts_dir = root / "data" / "final_test" / "contracts"
    processed_dir = root / "data" / "final_test" / "processed"
    labels_path = root / "data" / "labels" / "final_test_labels.jsonl"
    for d in (contracts_dir, processed_dir, labels_path.parent):
        d.mkdir(parents=True, exist_ok=True)

    labels = []
    for c in CONTRACTS:
        txt_path = contracts_dir / f"{c['dataset_id']}.txt"
        txt_path.write_text(contract_text(c), encoding="utf-8")
        doc = process_document(str(txt_path), language="tr")
        doc.update({"dataset_id": c["dataset_id"], "split": "final_test", "contract_type": c["type"],
                    "perspective": c["perspective"], "synthetic": True})
        (processed_dir / f"{c['dataset_id']}.json").write_text(
            json.dumps(doc, ensure_ascii=False, indent=2), encoding="utf-8")

        # Map "Madde N" headings to clause ids; fail loudly if segmentation differs.
        by_heading = {}
        for ch in doc["clauses"]:
            if ch["kind"] == "clause":
                by_heading.setdefault(ch["heading"], ch["clause_id"])
        assert len(by_heading) == len(c["clauses"]), (c["dataset_id"], len(by_heading), doc["warnings"])

        for i, (heading, body, kind, category) in enumerate(c["clauses"], start=1):
            labels.append({
                "schema_version": "1.0",
                "dataset_id": c["dataset_id"],
                "document_id": doc["document_id"],
                "clause_id": by_heading[f"Madde {i}"],
                "clause_number": i,
                "split": "final_test",
                "perspective": c["perspective"],
                "task": "synthetic_risk_detection",
                "is_risky": kind == "R",
                "risk_categories": [category] if category else [],
                "item_type": {"R": "risky", "H": "hard_negative", "N": "neutral"}[kind],
                "label_origin": "AI_authored_independent_final_test",
                "review_status": "human_reviewed",
                "reviewed_by": ["Kübra Alkan"],
                "reviewed_at": "2026-12-02",
                "review_note": REVIEW_NOTES.get((c["dataset_id"], i), ""),
            })

    with labels_path.open("w", encoding="utf-8") as f:
        for row in labels:
            f.write(json.dumps(row, ensure_ascii=False) + "\n")
    n_risky = sum(r["is_risky"] for r in labels)
    print(f"{len(CONTRACTS)} contracts, {len(labels)} clauses, {n_risky} risky -> {labels_path}")


if __name__ == "__main__":
    main()
