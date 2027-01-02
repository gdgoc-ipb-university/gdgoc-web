import { describe, expect, it } from "vitest";
import { embed, embedText, meaningFloor } from "gdgoc-api/packages/shared/src/lib/gogo-memory";

/**
 * A small retrieval check of voyage-4 on Indonesian community facts (gdgoc-bot#159): each question is phrased unlike
 * its fact. It calls Voyage, so it runs only with a key, never in CI:
 *
 *   VOYAGE_API_KEY=… pnpm vitest run src/lib/gogo-memory.live.test.ts
 *
 * It prints the hit rate and the scores around `meaningFloor`.
 */
const key = process.env.VOYAGE_API_KEY?.trim();

const facts = [
  { kind: "fact", topic: "acara", text: "Komunitas sepakat nongkrong ngoding bareng tiap Jumat sore di perpustakaan", triggers: [] },
  { kind: "fact", topic: "channel", text: "Channel #cari-tim dipakai untuk mencari anggota tim lomba", triggers: [] },
  { kind: "fact", topic: "istilah", text: "Member menyebut sesi live coding mingguan dengan nama Ngopi Kode", triggers: [] },
  { kind: "fact", topic: "kebiasaan", text: "Server memutuskan diskusi soal politik tidak dibahas di channel umum", triggers: [] },
  { kind: "fact", topic: "acara", text: "Mabar Valorant diadakan setiap Sabtu malam setelah jam sembilan", triggers: [] },
  { kind: "fact", topic: "channel", text: "Pertanyaan soal error kode sebaiknya ditulis di #tanya-ngoding beserta potongan kodenya", triggers: [] },
  { kind: "fact", topic: "istilah", text: "Kata 'deploy jumat' dipakai sebagai candaan untuk keputusan yang nekat", triggers: [] },
  { kind: "fact", topic: "kebiasaan", text: "Member baru biasanya memperkenalkan diri di #kenalan dengan nama, kampus, dan minat", triggers: [] },
  { kind: "fact", topic: "acara", text: "Study group machine learning pindah dari Rabu ke Kamis malam mulai bulan ini", triggers: [] },
  { kind: "rule", topic: "candaan", text: "Kalau ada yang mengeluh merge conflict, hibur dengan candaan ringan soal git", triggers: ["merge conflict"] },
  { kind: "fact", topic: "kebiasaan", text: "Komunitas memakai bahasa Indonesia santai, tapi istilah teknis tetap bahasa Inggris", triggers: [] },
  { kind: "fact", topic: "acara", text: "Server sepakat voice channel belajar dibuka sampai jam sebelas malam saja", triggers: [] },
] as const;

/** Each question and the index of the fact that answers it. */
const questions: [string, number][] = [
  ["server dulu memutuskan apa soal ngoding bareng tiap minggu?", 0],
  ["kapan biasanya kumpul buat coding bareng?", 0],
  ["what did the server decide about weekly coding meetups?", 0],
  ["kalau mau cari teman satu tim buat lomba, ke channel mana?", 1],
  ["aku butuh partner hackathon, posting di mana ya?", 1],
  ["Ngopi Kode itu apa sih?", 2],
  ["boleh nggak ngomongin pemilu di general?", 3],
  ["what's the rule about political talk here?", 3],
  ["ada jadwal main game bareng nggak?", 4],
  ["kodeku error, nanya di channel apa?", 5],
  ["maksudnya deploy jumat apa?", 6],
  ["anak baru harus ngapain dulu di server ini?", 7],
  ["how do newcomers introduce themselves?", 7],
  ["study group ML sekarang hari apa?", 8],
  ["kelas machine learning jadinya pindah ke kapan?", 8],
  ["git-ku conflict terus, sebel", 9],
  ["di sini ngobrolnya pakai bahasa apa?", 10],
  ["voice buat belajar buka sampai jam berapa?", 11],
  ["sampai jam berapa boleh belajar bareng di VC?", 11],
  ["keputusan server soal batas waktu voice malam?", 11],
];

/** Questions no fact answers: their best score should stay under the floor. */
const unrelated = [
  "resep nasi goreng yang enak gimana?", "siapa presiden pertama Indonesia?", "harga laptop gaming sekarang berapa?",
  "cuaca di Bogor besok gimana?", "rekomendasi film horor dong", "how do I center a div in CSS?",
];

const cosine = (a: number[], b: number[]) => a.reduce((sum, x, i) => sum + x * b[i]!, 0) / (Math.hypot(...a) * Math.hypot(...b));

describe.skipIf(!key)("voyage-4 on Indonesian community facts (live)", () => {
  it("finds the fact for paraphrased questions, and keeps unrelated ones under the floor", { timeout: 60_000 }, async () => {
    const documents = await embed(facts.map((fact) => embedText(fact)), "document", key!);
    const queries = await embed([...questions.map(([question]) => question), ...unrelated], "query", key!);
    let top1 = 0, top3 = 0;
    const lowestHit: number[] = [];
    questions.forEach(([question, expected], i) => {
      const ranked = documents.map((vector, index) => ({ index, score: cosine(queries[i]!, vector) })).sort((a, b) => b.score - a.score);
      const at = ranked.findIndex((hit) => hit.index === expected);
      if (at === 0) top1++;
      if (at >= 0 && at < 3) top3++;
      lowestHit.push(ranked[at]!.score);
      if (at !== 0) console.log(`miss at rank ${at + 1}: "${question}" (${ranked[at]!.score.toFixed(3)} vs ${ranked[0]!.score.toFixed(3)})`);
    });
    const unrelatedBest = unrelated.map((_, j) => Math.max(...documents.map((vector) => cosine(queries[questions.length + j]!, vector))));
    console.log(`voyage-4: top-1 ${top1}/${questions.length}, top-3 ${top3}/${questions.length}; ` +
      `lowest score of a right fact ${Math.min(...lowestHit).toFixed(3)}; best score of an unrelated question ${Math.max(...unrelatedBest).toFixed(3)}; floor ${meaningFloor}`);
    expect(top3 / questions.length).toBeGreaterThanOrEqual(0.9);
    expect(Math.min(...lowestHit)).toBeGreaterThanOrEqual(meaningFloor);
    expect(Math.max(...unrelatedBest)).toBeLessThan(meaningFloor);
  });
});
