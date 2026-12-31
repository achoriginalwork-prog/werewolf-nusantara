import React, { useEffect, useState } from 'react';
import { X, Moon, Sun, ShieldAlert, Sparkles } from 'lucide-react';
import type { GameMode } from '../types/game';
import { ROLE_LIST_BY_MODE } from '../data/roles';

interface RulesModalProps {
  initialMode?: GameMode;
  onClose: () => void;
}

export const RulesModal: React.FC<RulesModalProps> = ({ initialMode = 'one_night', onClose }) => {
  const [tab, setTab] = useState<'guide_on' | 'guide_cl' | 'roles_on' | 'roles_cl'>(
    initialMode === 'one_night' ? 'guide_on' : 'guide_cl'
  );

  useEffect(() => {
    const prevOverflow = document.documentElement.style.overflow;
    document.documentElement.style.overflow = 'hidden';
    return () => {
      document.documentElement.style.overflow = prevOverflow;
    };
  }, []);

  const teamLabel = (team: string) => {
    if (team === 'werewolf') return { text: 'Tim Werewolf', cls: 'badge-wolf' };
    if (team === 'tanner') return { text: 'Independen (Tanner)', cls: 'badge-tanner' };
    return { text: 'Tim Warga Desa', cls: 'badge-village' };
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-sheet" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div>
            <h2 className="modal-title">📖 Buku Aturan & Peran</h2>
            <p className="modal-subtitle">Panduan resmi Mode 1 Malam & Mode Klasik</p>
          </div>
          <button className="icon-btn" onClick={onClose} aria-label="Tutup">
            <X size={20} />
          </button>
        </div>

        <div className="tab-scroll">
          <button
            className={`tab-pill ${tab === 'guide_on' ? 'active' : ''}`}
            onClick={() => setTab('guide_on')}
          >
            ⚡ Aturan 1 Malam
          </button>
          <button
            className={`tab-pill ${tab === 'roles_on' ? 'active' : ''}`}
            onClick={() => setTab('roles_on')}
          >
            🃏 Peran 1 Malam ({ROLE_LIST_BY_MODE.one_night.length})
          </button>
          <button
            className={`tab-pill ${tab === 'guide_cl' ? 'active' : ''}`}
            onClick={() => setTab('guide_cl')}
          >
            🌕 Aturan Klasik
          </button>
          <button
            className={`tab-pill ${tab === 'roles_cl' ? 'active' : ''}`}
            onClick={() => setTab('roles_cl')}
          >
            🐺 Peran Klasik ({ROLE_LIST_BY_MODE.classic.length})
          </button>
        </div>

        <div className="modal-body">
          {tab === 'guide_on' && (
            <div className="rules-section">
              <div className="rule-card highlight-card">
                <h3>⚡ Ringkasan Mode 1 Malam</h3>
                <p>
                  Permainan super cepat & penuh teka-teki hanya dalam <strong>1 Malam</strong> dan{' '}
                  <strong>1x Voting</strong>! Tidak ada pemain yang tereliminasi di malam hari,
                  namun kartu peran bisa berpindah tangan tanpa kamu sadari!
                </p>
              </div>

              <div className="rule-card">
                <h4>1. Persiapan Kartu</h4>
                <p>
                  Secara default jumlah kartu sama persis dengan <strong>Jumlah Pemain</strong>{' '}
                  (misal 5 pemain = 5 kartu). Kamu juga bisa mengaktifkan opsi{' '}
                  <strong>+3 Kartu Tengah</strong> di pengaturan peran jika ingin ada kartu misteri
                  di tengah.
                </p>
              </div>

              <div className="rule-card">
                <h4>
                  <Moon size={16} /> 2. Fase Malam (1 Malam Saja)
                </h4>
                <p>
                  Taruh HP di tengah meja dan semua pemain menutup mata. <strong>Narator Suara</strong>{' '}
                  memanggil peran sesuai urutan bangun untuk mengintip atau menukar kartu. Jika
                  ada <strong>2 pemain atau lebih</strong> pada satu peran aksi yang sama (misal 2
                  Robber atau 2 Seer), masing-masing akan mendapat nomor urut (<strong>Robber 1</strong>,{' '}
                  <strong>Robber 2</strong>, dst.) dan <strong>dipanggil satu per satu</strong> oleh
                  Narator. Jika suatu peran berada di Kartu Tengah, Narator <em>tetap memanggilnya</em>{' '}
                  dengan hitungan waktu otomatis agar tidak bocor!
                </p>
              </div>

              <div className="rule-card">
                <h4>
                  <Sun size={16} /> 3. Diskusi, Tap Kartu Eksekusi, & Spill Peran
                </h4>
                <p>
                  Semua pemain berdebat mencari siapa yang <strong>saat ini</strong> memegang kartu
                  Werewolf (ingat: peranmu ditentukan oleh <strong>kartu terakhir</strong> yang kamu
                  pegang!).
                </p>
                <ul className="rule-list">
                  <li>
                    Saat voting, <strong>tap kartu nama pemain</strong> yang disepakati untuk
                    dibunuh → konfirmasi <strong>Ya / Tidak</strong>.
                  </li>
                  <li>
                    Layar akan langsung <strong>Spill (membuka) peran pemain tersebut</strong>!
                  </li>
                  <li>
                    Jika masih ada Werewolf yang hidup, warga lanjut <strong>diskusi & voting lagi</strong>{' '}
                    sampai seluruh Werewolf mati!
                  </li>
                </ul>
              </div>

              <div className="rule-card">
                <h4>
                  <Sparkles size={16} /> 4. Syarat Menang Mode 1 Malam
                </h4>
                <ul className="rule-list">
                  <li>
                    <strong>🪦 Tanner Menang (Langsung Tamat):</strong> Begitu Tanner terbunuh saat
                    voting, permainan langsung tamat dan Tanner menang!
                  </li>
                  <li>
                    <strong>🧑‍🌾 Warga Desa Menang:</strong> Jika seluruh Werewolf berhasil dieksekusi
                    sampai habis.
                  </li>
                  <li>
                    <strong>🐺 Werewolf (+ Minion) Menang:</strong> Jika warga salah mengeksekusi
                    hingga jumlah Werewolf menyamai jumlah warga tersisa!
                  </li>
                </ul>
              </div>
            </div>
          )}

          {tab === 'guide_cl' && (
            <div className="rules-section">
              <div className="rule-card highlight-card">
                <h3>🌕 Ringkasan Mode Klasik (Multi-Malam)</h3>
                <p>
                  Mode permainan Werewolf tradisional yang berlangsung beberapa siklus{' '}
                  <strong>Malam → Siang → Voting</strong> sampai salah satu kubu menguasai desa!
                </p>
              </div>

              <div className="rule-card">
                <h4>1. Persiapan Kartu</h4>
                <p>
                  Jumlah kartu sama persis dengan <strong>Jumlah Pemain</strong>. HP dioper bergantian
                  agar setiap pemain mengetahui peran rahasianya.
                </p>
              </div>

              <div className="rule-card">
                <h4>
                  <Moon size={16} /> 2. Siklus Malam
                </h4>
                <p>
                  Setiap malam, kawanan <strong>Werewolf</strong> memilih 1 warga untuk dimangsa,{' '}
                  <strong>Doctor</strong> memilih 1 orang untuk dilindungi, <strong>Seer</strong>{' '}
                  menerawang aura jahat/baik pemain, dan <strong>Witch</strong> bisa memakai ramuan
                  penyelamat atau racun.
                </p>
              </div>

              <div className="rule-card">
                <h4>
                  <Sun size={16} /> 3. Pagi, Diskusi, Tap Kartu Eksekusi & Spill Peran
                </h4>
                <p>
                  Saat matahari terbit, diumumkan siapa warga yang gugur semalam. Pemain yang masih
                  hidup berdiskusi lalu masuk ke layar voting dengan tampilan <strong>semua kartu pemain</strong>:
                </p>
                <ul className="rule-list">
                  <li>
                    <strong>Tap kartu pemain</strong> yang disepakati untuk dieksekusi → muncul
                    konfirmasi <strong>Ya / Tidak</strong>.
                  </li>
                  <li>
                    Setelah dikonfirmasi, layar langsung <strong>menampilkan (Spill) peran asli</strong>{' '}
                    pemain tersebut!
                  </li>
                  <li>
                    Jika masih ada Werewolf dan warga belum habis, permainan berlanjut ke malam berikutnya
                    (atau warga juga boleh memilih <strong>Lewati Eksekusi</strong> bila sepakat tidak
                    membunuh siapa pun hari itu).
                  </li>
                </ul>
              </div>

              <div className="rule-card">
                <h4>
                  <ShieldAlert size={16} /> 4. Syarat Menang Mode Klasik
                </h4>
                <ul className="rule-list">
                  <li>
                    <strong>🧑‍🌾 Warga Desa Menang:</strong> Jika seluruh Werewolf (+ Wolf Cub) telah
                    tereliminasi.
                  </li>
                  <li>
                    <strong>🐺 Werewolf Menang:</strong> Jika jumlah Werewolf yang masih hidup sudah{' '}
                    <strong>sama dengan atau lebih banyak</strong> dari jumlah non-Werewolf yang hidup.
                  </li>
                  <li>
                    <strong>🃏 Tanner Menang:</strong> Menang seketika jika warga mengeksekusinya
                    lewat voting siang!
                  </li>
                  <li>
                    <strong>💘 Sepasang Kekasih (Cupid):</strong> Jika 1 Werewolf & 1 Warga dipasangkan
                    oleh Cupid, mereka menang bersama apabila tinggal mereka berdua yang bertahan hidup.
                  </li>
                </ul>
              </div>
            </div>
          )}

          {(tab === 'roles_on' || tab === 'roles_cl') && (
            <div className="roles-catalog">
              {ROLE_LIST_BY_MODE[tab === 'roles_on' ? 'one_night' : 'classic']
                .slice()
                .sort((a, b) => (a.wakeOrder ?? 999) - (b.wakeOrder ?? 999))
                .map((role) => {
                  const badge = teamLabel(role.team);
                  return (
                    <div key={role.id} className="catalog-role-card" style={{ borderColor: `${role.color}55` }}>
                      <div className="catalog-role-top">
                        <div className="catalog-role-title">
                          <span className="role-emoji-lg">{role.emoji}</span>
                          <div>
                            <h4>{role.name}</h4>
                            <span className={`team-badge ${badge.cls}`}>{badge.text}</span>
                          </div>
                        </div>
                        <span className="wake-pill">
                          {role.wakeOrder !== null
                            ? `Bangun #${role.wakeOrder}`
                            : 'Pasif (Tidak Bangun)'}
                        </span>
                      </div>
                      <p className="catalog-desc">{role.fullRule}</p>
                      <div className="catalog-tip">
                        <strong>💡 Tips:</strong> {role.tips}
                      </div>
                    </div>
                  );
                })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
