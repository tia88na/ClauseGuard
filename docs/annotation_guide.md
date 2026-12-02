# Etiketleme ve veri kalitesi kılavuzu

## İki görev, iki ayrı doğru cevap türü

CUAD gold kayıtları kaynak uzman anotasyonlarının dönüştürülmüş halidir: soru, madde kategorisi, metin aralığı ve cevap yok bilgisi. Bu dönüşümde “riskli” kararı eklenmedi. `risk_label` her zaman null.

Türkçe gold dosyasının adı özellikle `demo_risk_draft.jsonl`: sentetik maddeler için AI tarafından önerilmiş TASLAK etiketler. `review_status=needs_independent_human_review`. Test sonuçlarını “uzman etiketli gerçek sözleşme başarısı” diye sunmayın.

## Her maddeyi nasıl inceleyeceksiniz?

1. Önce belgenin tamamını ve `perspective` tarafını okuyun. Bir taraftan avantajlı görünen koşul diğer taraf için risk olabilir.
2. Cihan ve ikinci değerlendirici birbirinin cevabını görmeden karar versin. Mümkünse ilk turda taslak etiketi de göstermeyin.
3. Hedef kategoriye giren açık bir koşul varsa `is_risky=true`; kategori ve metinden kanıt belirleyin. Belirsizliği zorla false yapmayın; inceleme notuna yazın ve çözülene kadar final test dışında tutun.
4. `false`, yalnızca hedef taksonomiye göre risk işaretlenmediği anlamına gelsin. “Her hukuk düzeninde güvenli” anlamına gelmesin.
5. Görüş ayrılıklarını kaydedin, birlikte uzlaştırın; hukuk yorumu gereken yerleri yetkin incelemeye ayırın. Onaylanmamış maddeleri performans hesabında kullanıyorsanız bunu açıkça taslak/sentetik ölçüm olarak belirtin.
6. `human_review_template.jsonl` içindeki iki değerlendirici ve uzlaştırma alanlarını doldurun. Ayrı bir `demo_risk_reviewed.jsonl` kopyasına sonuçları, gerçek değerlendirici isimlerini ve inceleme tarihini ekleyin.

## Önerilen proje kategorileri

Bunlar hukuki geçersizlik sınıfları değil, ekipçe doğrulanacak ürün etiketleridir. Etiketler çoklu olabilir; mevcut yapay örnekler her riskli maddede tek hedef kategori içerir.

- `unilateral_change`: tek taraflı, sınırı belirsiz bedel/koşul değişikliği.
- `unconditional_forfeiture`: ifa edilmiş yükümlülüklere veya alınmayan hizmete rağmen bedel/teminatın koşulsuz tutulması.
- `unlimited_liability`: kusur/konu/tutar bakımından geniş ve sınırsız sorumluluk.
- `disproportionate_penalty`: küçük ihlale yüksek sabit bedel ve üst sınır yokluğu gibi tasarlanmış aday.
- `broad_ip_transfer`: sözleşmeyle ilgisiz veya önceki fikri çalışmaların da devri.
- `mandatory_disclosure_block`: zorunlu açıklamalar için dahi istisna bırakmayan yasak.
- `blanket_waiver`: itiraz, talep veya karşı taraf sorumluluğundan kapsamlı peşin feragat.
- `open_ended_payment`: ödeme yükümlülüğünün ya da ödeme bekleyişinin süresiz/belirsiz olması.
- `asymmetric_termination`: bir tarafa sona erdirme yetkisi, diğerine çıkış yasağı.
- `unrestricted_access`: denetim bahanesiyle proje dışı özel veri/hesaplara sınırsız erişim.
- `overbroad_noncompete`: faaliyet, süre ve coğrafya bakımından aşırı geniş rekabet kısıtı.
- `unbounded_scope`: ek iş ve düzeltmelerin ücret/süre/sayı sınırı olmaması.

## Değerlendirme tasarımı

Demo/dev/test ayrımını madde bazında rastgele yapmayın; aynı sözleşmenin maddeleri aynı bölümde kalsın. Aynı sözleşmenin PDF ve TXT kopyalarını farklı bölümlere koymayın. Yeni varyantlar üretirken aynı şablon ailesini de tek bölümde tutun. Mevcut altı sözleşme küçük bir başlangıçtır; farklı yazar ve şablonlardan bağımsız yeni örnekler ekleyin.

Riskte birim madde olsun. İkili Precision = TP/(TP+FP), Recall = TP/(TP+FN), F1 = 2TP/(2TP+FP+FN), false-positive rate = FP/(FP+TN). Payda sıfırsa bunu tanımsız olarak raporlayın veya önceden belirlenmiş kuralı açıklayın. Bir maddeyi birden çok chunk nedeniyle tekrar saymayın. Kategori bazlı ölçümler yapılacaksa çok etiketli tanımı ayrıca kararlaştırın. Etiketi olmayan giriş parçasını negatif sınıf olarak eklemeyin.

Bu ölçümleri test sorumlusu gerçek model çalıştırmalarından hesaplayacak. Paket hazırlanırken LLM modeli çalıştırılmadı; F1, gecikme, token maliyeti ve zaman tasarrufu sonucu yok.

## Gerçek belge denemesi

İzinli ve kişisel verisiz yeni bir PDF ile DOCX deneyin. Çıkarılan metni belgeyle yan yana okuyun: başlık, olumsuzluk, tutar, yüzde, tarih, istisna, tablo ve son sayfa eksik mi? Belgeyi onaylamadan modele göndermeyin. Gönderim kararının ürün akışındaki tasarımını backend/LLM ekibi belirlesin.

Başarısız örnek olarak görüntü tabanlı PDF'nin OCR gerektirip durmasını raporlayabilirsiniz. “Model yanlış risk buldu” gibi bir başarısızlığı ancak modelle gerçekten gözlemlediğinizde rapora ekleyin.
