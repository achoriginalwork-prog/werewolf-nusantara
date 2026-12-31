# Panduan Build & Update APK Android via GitHub Actions

Workflow di `.github/workflows/build-apk.yml` dan konfigurasi `android/app/build.gradle` sudah diatur otomatis untuk:
1. **Persistent Signing Key (`werewolf-signing.jks`)** — dibuat otomatis pada build pertama dan disimpan ke repo kamu, sehingga setiap update `.apk` ke depannya bisa **langsung di-install menimpa aplikasi lama** tanpa perlu *uninstall* dulu!
2. **Auto-Increment Version (`v1.0.1`, `v1.0.2`, dst.)** — nomor versi naik otomatis setiap kali kamu push update baru.
3. **GitHub Releases Direct Download** — selain di tab *Actions*, file **`Werewolf-Nusantara-Latest.apk`** langsung terbit di menu **Releases** repository GitHub-mu supaya bisa langsung di-download dari HP Android tanpa perlu ekstrak file `.zip`!

---

## Cara Upload Pertama Kali & Cara Update Nantinya
1. Push folder `werewolf-android` ini ke repository GitHub milikmu (bisa *Private* maupun *Public*).
2. Buka halaman repository di GitHub → klik tab **Actions** → tunggu sekitar **2 menit** sampai workflow **Build & Release Android APK** centang hijau ✅.
3. Buka bagian **Releases** di sisi kanan halaman GitHub (atau dari HP Android) → ketuk **`Werewolf-Nusantara-Latest.apk`** untuk download & install!
4. **Saat ingin update fitur nanti:** cukup edit kode / minta bantuan update → `git push` → dalam 2 menit versi baru (`v1.0.2`, `v1.0.3`, dst.) otomatis muncul di **Releases**!
