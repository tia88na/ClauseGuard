# Ekip için veri arayüzü - v1.0

## Kim ne alıyor?

Ekip lideri: `data.py`, `src/data/`, `requirements.txt` bağımlılıkları ve bu doküman. Mevcut requirements dosyası varsa üzerine yazmak yerine bağımlılıkları birleştirsin. Kendi `pipeline.py` akışından `process_document()` çağırsın.

LLM sorumlusu: `data/processed/kira_01.json` ile başlayabilir. Üç analiz yaklaşımı da aynı belgeyi, taraf perspektifini ve hedef kategorileri kullanmalı. Tam belge yaklaşımı `normalized_text`; madde yaklaşımı aynı `clause_id` altındaki parça grupları; Extractor + Critic aynı madde kimlikleri üzerinden çalışmalı. Model çıktısı `clause_id` bilgisini korumalı.

Arayüz sorumlusu: `clauses` içindeki metinleri ve kimlikleri kullanabilir. Model sonucunu aynı kimlikle karta bağlasın. `warnings` listesini yükleme sonucunda göstersin. Kaynak metin vurgulaması için `raw_text[char_start:char_end]` kullanılır; normalize metne aynı indeksler uygulanmaz.

Test sorumlusu: `data/labels/` içindeki etiketleri yalnızca değerlendirme sırasında okur. İnsan incelemesini Cihan ile birlikte yapar. CUAD çıkarma ve Türkçe risk değerlendirmesini ayrı çalıştırır; risk için CUAD `is_impossible` alanını negatif sınıf saymaz.

## Python çağrısı

```python
from data import process_document

document = process_document("sozlesme.pdf", language="tr")
print(document["document_id"])
for chunk in document["clauses"]:
    print(chunk["clause_id"], chunk["text"])
```

Tam örnek: `examples/consume_data.py`. `preamble` giriş metnidir; risk F1 hesabında etiketli madde gibi sayılmaz. Giriş bağlamı olarak tutulabilir.

## Alanların anlamı

- `schema_version`: `1.0`. Biçim değişecekse ekipte duyurun.
- `document_id`: çıkarılmış ham metnin SHA-256 özetinden üretilir. Dosya yeniden adlandırılsa da aynı metinde sabittir. PDF ve TXT aynı sözleşme olsa bile satır kırılımları farklıysa kimlikleri farklı olabilir.
- `raw_text`: metin çıkarıcının ürettiği metin. Dosyanın görsel düzeninin birebir temsili değildir.
- `normalized_text`: boşlukları birleştirilmiş, harf büyüklüğü ve Türkçe karakterleri korunmuş metin.
- `clauses`: gerekirse alt parçalara ayrılmış madde listesi. İsmi “clauses” olsa da `kind=paragraph` sezgisel paragraf, `kind=preamble` giriş anlamındadır.
- `clause_id`: tüm alt parçalarda ortak madde kimliği. Bir madde model tarafından birden çok kez riskli bulunursa değerlendirmede tek madde sayılmalı.
- `chunk_id`: alt parçaya özgü kimlik. `part_index` ve `part_count` birleştirme sırasını gösterir.
- `char_start`, `char_end`: `raw_text` içinde sıfır tabanlı karakter aralığı; bitiş dahil değil. Python Unicode sayımıdır. JavaScript'te özellikle emoji gibi karakterlerde dönüştürme gerekebilir.
- `text`, `raw_text` (parça içinde): normalize ve kaynak parça metinleri.
- `pages`: PDF'de birden başlayan sayfa numaraları; DOCX/TXT'de boş liste.
- `warnings`: OCR, okuma sırası, paragraf yedeği ve bölünmüş uzun madde gibi inceleme notları.

## Risk modeli için önerilen çıktı

Bu alanlar veri işleme kodunun ürettiği tahminler değildir; LLM sorumlusuyla üzerinde anlaşılacak öneridir:

```json
{
  "document_id": "girdiden gelen kimlik",
  "clause_id": "girdiden gelen madde kimliği",
  "is_risky": true,
  "risk_categories": ["unilateral_change"],
  "evidence_quote": "belgeden aynen alınmış metin",
  "explanation_tr": "bu taraf açısından neden incelenmeli",
  "safer_alternative_tr": "inceleme gerektiren alternatif öneri"
}
```

`evidence_quote` gerçekten kaynakta var mı doğrulayın. Modelin uydurduğu karakter indeksine güvenmeyin. Model çıktısının şema kontrolü ve yeniden deneme mantığı AI/LLM sorumlusuna aittir. Bu paket model çağrısı yapmaz.

## CUAD tüketimi

`inputs.jsonl` sözleşme bağlamlarını içerir. QA değerlendirmesi yapılıyorsa ilgili `question` ve `context_id` modele verilir; `answers` ve `is_impossible` verilmez. Cevap aralıkları ilgili bağlamın `raw_text` alanına aittir. Çıkarma metriğinde bir sorunun birden çok doğru cevabı olabileceğini koruyun.

CUAD gold alanlarını normalleştirilmiş metne taşıyamazsınız; kaynak metnin boşluklarını değiştirmek indeksleri kaydırır. Yeniden chunking yaparsanız her parçanın bağlam içindeki başlangıcını koruyun ve cevap aralıklarını buna göre eşleyin.

## Türkçe değerlendirme anlaşması

TXT işlenmiş çıktıları kanonik kimlikleri belirler. Her PDF/TXT çifti tek belgedir; iki test örneği sayılmaz. Risk modelinin sonucu kanonik `clause_id` ile eşleşmeli. PDF üzerinde ayrıca test ederseniz o PDF'den çıkan kimliklere ayrı bir etiket eşlemesi oluşturun; TXT kimliklerini körlemesine kullanmayın.

İki demo, iki geliştirme, iki `test_candidate` belgesi var. Prompt ayarı yalnızca demo/dev üzerinde yapılmalı. Test adayı örnekleri bu paketle birlikte yazıldığı için tam bağımsız değildir. Test sorumlusu ayrı belge/şablonlardan insan kontrolünden geçmiş bir final test seti eklemelidir. Model çıktısı eksikse maddeyi sessizce atlamayın; eksik tahmin sayısını raporlayıp önceden belirlenmiş değerlendirme kuralını uygulayın.

## Teknik teslim kabulü

1. Ekip lideri kendi makinesinde örnek PDF komutunu çalıştırır.
2. Model sorumlusu JSON'u okuyup aynı madde kimlikleriyle sonuç döndürür.
3. Arayüz sorumlusu sonuçları doğru maddelerde gösterebilir.
4. Test sorumlusu etiket dosyasıyla kimlik üzerinden eşleştirir.
5. Cihan ile test sorumlusu Türkçe etiketleri ve gerçek örneklerde bölüm sınırlarını inceler.

Bu beş adım tamamlanınca veri bileşeni ekip içinde devredilmiş olur. Tam uygulama, performans sonuçları ve son rapor ayrıca tamamlanmalıdır.
