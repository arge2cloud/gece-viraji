# Gece Virajı

Telefon tarayıcısında oynanan, three.js ile yapılmış özgün bir neon yarış oyunu. Beş yapay zekâ rakibe karşı 3 tur.

- **Oynamak için:** `index.html` + `game.js` statik olarak servis edilir (GitHub Pages'e doğrudan konabilir). Derleme gerekmez.
- **Kontroller (telefon):** sol tuşlar direksiyon, DRIFT basılı tutulup bırakılınca turbo, FREN. Otomatik gaz menüden kapatılabilir; kapatılınca GAZ tuşu çıkar. "Eğerek sür" seçeneği HTTPS'te jiroskopla sürmeyi açar.
- **Klavye:** ok tuşları / WASD, Boşluk = drift, P/Esc = mola.
- **Ses:** tüm sesler ve müzik Web Audio ile anlık üretilir; dışarıdan ses dosyası yoktur.
- **Kaynak:** `src/main.js`. `npm install && npm run build` ile `game.js` yeniden üretilir.
- **Test:** `npm test` oyunu sahte bir WebGL ile Node'da çalıştırıp 3 turluk bir yarışı baştan sona simüle eder.

three.js MIT lisanslıdır; lisans notu `game.js` sonunda yer alır.
