# Labirent Tank (Türkçe kılavuz)

Rastgele bir labirentte geçen hızlı, 2 boyutlu bir tank oyunu. Yerel ağda tarayıcıda oynanır.
Bir bilgisayar küçük bir Python sunucusu çalıştırır; diğerleri sadece bir web sayfası açar, hiçbir şey kurulmaz.
Mermiler duvarlardan seker, her round'da yeni bir labirent çizilir ve haritada özel güçler çıkar.

[English README](README.md)

![Çok oyunculu maç](docs/multiplayer.png)

## Oyunu Türkçe oynamak

İlk açılışta oyun klasöründe `settings.txt` dosyası oluşur. Dosyayı Not Defteri ile açıp en üstteki satırı
`language = tr` yapın, kaydedin ve oyunu yeniden başlatın. Siyah pencere, tarayıcıdaki oyun ve ayar
dosyasındaki açıklamalar Türkçe olur.

Bunun yerine her oyuncu kendi tarayıcısında adresin sonuna `?lang=tr` ekleyebilir.
Örneğin: `http://192.168.1.23:8280/?lang=tr`

Eski sürümden kalan bir `ayarlar.txt` dosyası varsa ayarlarınız otomatik olarak `settings.txt`'ye aktarılır
ve dil Türkçe olarak seçilir.

## Kurulum (sadece sunucu olacak bilgisayarda, bir kez)

1. Python 3.10 veya daha yenisini kurun: https://www.python.org/downloads/
   Kurulumun ilk ekranında **"Add python.exe to PATH"** kutusunu işaretleyin.
2. Oyun klasöründe bir komut penceresi açın. Bunun için klasörün adres çubuğuna `cmd` yazıp Enter'a basın.
   Sonra şunu çalıştırın:
   ```
   python -m pip install -r requirements.txt
   ```
   Bu komut numpy ve numba kütüphanelerini kurar. numba, fizik ve bot hesaplarını makine koduna derleyerek oyunu hızlandırır.
   numba kurulamazsa oyun yine çalışır; botlar biraz daha az hesap yapar.

## Çalıştırma

```
python LabirentTank.py              (2 kişilik)
python LabirentTankSinglePlayer.py  (bota karşı)
python LabirentTankMultiplayer.py   (2-8 oyuncu)
python LabirentTankLocal.py         (aynı klavyede 2 oyuncu, en fazla 6 bot)
```

İsterseniz `.py` dosyasına çift tıklayarak da başlatabilirsiniz.
Siyah bir pencere açılır ve tarayıcı oyunu kendiliğinden açar. Diğer oyuncular, siyah pencerede yazan adresi
(ör. `http://192.168.1.23:8080`) kendi tarayıcılarına yazar.

İlk açılışta Windows Güvenlik Duvarı "Python" için izin isteyebilir. **"Özel ağlar"** işaretliyken izin verin,
yoksa diğer bilgisayarlar bağlanamaz.

## Kontroller

- **İleri / geri:** Yukarı / Aşağı ok (veya W / S)
- **Dönme:** Sol / Sağ ok (veya A / D)
- **Ateş / güç kullanma:** Boşluk (veya Enter)
- **Zorluk değiştirme (tek kişilik):** Esc
- **Bağlantı / performans bilgisi:** F2

## Kurallar

- İlk vuran round'u kazanır; skor sürekli tutulur.
- Mermiler duvarlardan seker. Kendi merminiz de sizi vurabilir; o zaman puan rakibe gider.
- Aynı anda en fazla 8 mermi atılabilir. Mermi 10 kez seker; 11. sekmede ya da 9 saniye dolunca kaybolur.
- Her round'da yeni bir labirent çizilir ve tanklar birbirinden uzak yerlerde başlar.

## Özel güçler

Haritada rastgele yerlerde güç simgeleri çıkar; üzerinden geçen tank gücü alır.
Aynı anda 1 silah gücü + 1 pasif güç taşınabilir. Silah güçleri Boşluk ile kullanılır; bitince normal mermiye dönülür.

- <img src="docs/icons/laser.png" width="20" height="20" alt=""> **Lazer:** Boşluk'a basınca 0,5 sn nişan alırsın, sonra ışın çıkar. Işın duvarları delip geçer ve önündeki rakibe doğru hafifçe kıvrılır.
- <img src="docs/icons/gatling.png" width="20" height="20" alt=""> **Makineli:** Boşluk'u basılı tut: 20 küçük mermi veya 3 saniye.
- <img src="docs/icons/frag-bomb.png" width="20" height="20" alt=""> **Parça bombası:** Yavaş bomba atar. Tekrar Boşluk'a basınca ya da 3 sn dolunca her yöne parça saçarak patlar.
- <img src="docs/icons/homing-missile.png" width="20" height="20" alt=""> **Güdümlü füze:**
  - Rakibe kilitli çıkar ve labirentte yol bularak onu takip eder.
  - Hedef 3 sn görüşünden çıkarsa kilit kopar; füze koridorlarda arar ve **gördüğü ilk tanka** kilitlenir. Bu, füzeyi atan oyuncu da olabilir.
  - Burnundaki ışık kilitlendiği tankın rengindedir; arama sırasında sarı yanar.
- <img src="docs/icons/mine.png" width="20" height="20" alt=""> **Mayın:** 2 adet. 1,5 sn sonra kurulur, 2 sn sonra rakibin ekranından kaybolur. Üstünden geçen patlar (sen de!).
- <img src="docs/icons/shield.png" width="20" height="20" alt=""> **Kalkan:** 8 sn boyunca veya ilk isabete kadar korur.
- <img src="docs/icons/speed.png" width="20" height="20" alt=""> **Hız:** 6 sn boyunca %60 daha hızlı gidersin.
- <img src="docs/icons/invisibility.png" width="20" height="20" alt=""> **Görünmezlik:** 5 sn boyunca rakip seni göremez; sen kendini silik görürsün. Ateş edersen biter; mayın bırakmak görünmezliği bozmaz.
- <img src="docs/icons/aim-line.png" width="20" height="20" alt=""> **Nişan çizgisi:** 8 sn boyunca bir sonraki merminin namludan itibaren tüm sekme rotasını kesikli bir çizgi olarak görürsün. Çizgiyi sadece sen görürsün; süre azaldıkça soluklaşır.

## Tek kişilik (bota karşı)

Zorluğu fareyle ya da 1-4 tuşlarıyla seçersin:

- **Kolay:** Yavaş tepki verir, sık ıskalar, sadece doğrudan atış yapar.
- **Orta:** Bir kez sekerek vurabilir, hareketini tahmin eder, mermilerden kaçar.
- **Zor:** 3 sekmeye kadar hesaplar, hızlı tepki verir, güçleri taktiksel kullanır.
- **Çok Zor:** Neredeyse kusursuz nişan alır ve kaçar; 5 sekmeye kadar hesaplar.

Bot nerede olduğunu her zaman bilir ve labirentte yol bularak sana gelir.
Görünmezken seni göremez: son gördüğü yere gider ve çevrede arar.

## Çok oyunculu (2-8 oyuncu)

1. Sunucu bilgisayarda `LabirentTankMultiplayer.py`'yi çalıştırıp adını yaz. Bu bilgisayardaki oyuncu **oda sahibidir**.
2. Diğer oyuncular lobide yazan adrese girip adlarını yazar.
3. Oda sahibi maçı ayarlar:
   - **Mod:** herkes tek ya da takımlı (Kırmızı / Mavi).
   - **Takımlar:** oyuncular seçer ya da otomatik dengeli dağıtılır.
   - **Dost ateşi:** açık ya da kapalı.
   - **Round süresi:** süre dolunca round berabere biter.
   - **Maç hedefi:** bu puana ilk ulaşan maçı kazanır.
   - **Bot:** boş yerler istenen zorlukta botlarla doldurulabilir.
4. Oda sahibi **Başlat**'a basar.

**Puanlama:**
- **Herkes tek:** Her vuruş +1, round'u son kalan olarak bitiren +1. Kendini (veya dost ateşiyle arkadaşını) vurmak -1.
- **Takımlı:** Rakip takımın hepsini vuran takım round'u kazanır.

**Görünüm:** Takımlı modda takımdaki herkes aynı renktir. Kendi tankının altında sadece senin ekranında görünen
bir daire vardır ve isim etiketin belirgindir.

## Yerel 2 oyuncu (aynı klavye)

1. `LabirentTankLocal.py`'yi çalıştır. Tarayıcı iki oyuncunun ortak lobisini açar.
2. İki oyuncunun adını yazın; isterseniz en fazla 6 bot ekleyin ya da sadece ikiniz oynayın.
3. Mod, takımlar, dost ateşi, round süresi ve maç hedefini çok oyunculu moddaki gibi seçip **Başlat**'a basın.

- **1. oyuncu:** W A S D ile hareket, **F** ile ateş.
- **2. oyuncu:** ok tuşlarıyla hareket, **Boşluk** ile ateş.
- **Ateş tuşunu değiştirmek:** lobide oyuncunun yanındaki **Değiştir**'e basıp yeni tuşa basın. Tarayıcı bunu hatırlar;
  **Varsayılan** eski haline döndürür. Varsayılan tuşlar `settings.txt` dosyasındaki `local_p1_fire_key` ve
  `local_p2_fire_key` ayarlarından gelir (ör. `g`, `enter`, `rctrl`, `num0`).
- **Ortak ekran:** iki oyuncu da her şeyi görür; görünmezlik ve gizli mayınlar sadece botlara karşı işe yarar.
- Harita, kurallar ve puanlama çok oyunculu modla aynıdır. Oyun sadece bu bilgisayarda çalışır ve aynı anda tek bir
  tarayıcı sekmesinde açık olabilir.
- Bazı klavyeler aynı anda çok sayıda tuşa basılınca bazı tuşları algılamaz. Diğer oyuncu tuşlara basarken bir tuş
  bazen çalışmıyorsa başka ateş tuşları deneyin.

## Ayarlar

`settings.txt` dosyasında oyundaki neredeyse her sayı açıklamalı olarak durur:
- tank, mermi ve labirent ölçüleri;
- güçlerin sıklığı ve davranışı;
- bot zorluğu;
- çok oyunculu mod seçenekleri;
- yerel 2 oyuncu modunun varsayılan ateş tuşları.

Bir değeri değiştirip kaydedin ve oyunu yeniden başlatın. Hatalı bir değer yazarsanız siyah pencerede uyarı çıkar.
Dosyayı silerseniz varsayılan ayarlar geri gelir.

## Sorun giderme

- **Diğer bilgisayar bağlanamıyorsa:**
  - İki bilgisayar aynı Wi-Fi'ye veya modeme bağlı mı, kontrol edin.
  - Güvenlik duvarında Python'a "Özel ağlar" için izin verilmiş olmalı.
  - Ağ "Genel" olarak ayarlıysa "Özel" yapın.
  - Birden fazla adres yazıyorsa 192.168... ile başlayanı deneyin.
- **Oyun bir bilgisayarda takılıyorsa:** o bilgisayarda F2'ye basın; kırmızı görünen değer sebebi gösterir.
- **"python bulunamadı" hatası:** Python'u "Add python.exe to PATH" işaretli olarak yeniden kurun ya da `python` yerine `py` yazın.

## Güvenlik

Sunucuda şifre yoktur; ev veya ofis ağı için tasarlanmıştır.
Modemden port açarak internete **açmayın**.
