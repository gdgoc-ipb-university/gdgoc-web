import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { communityLinks } from "gdgoc-api/packages/shared/src/lib/community";
import sitemap from "./sitemap";
import TermsPage from "./ketentuan/page";

vi.mock("@/components/header", () => ({ Header: () => null }));
vi.mock("next/headers", () => ({ headers: async () => new Headers({ host: "www.gdgocipb.com" }) }));

afterEach(cleanup);

/** The terms of use (#426), which Google's OAuth branding page links to. */
describe("/ketentuan", () => {
  it("states the date it takes effect, and is listed in the sitemap", async () => {
    render(<TermsPage />);
    expect(screen.getByText(/^Berlaku sejak \d{1,2} \S+ \d{4}\./)).toBeTruthy();
    expect((await sitemap()).map((entry) => new URL(entry.url).pathname)).toContain("/ketentuan");
  });

  it.each([
    { rule: "GDGoC IPB is not Google", pattern: /GDGoC IPB bukan Google/ },
    // The participant profile (#458): open to non-members, and not a membership.
    { rule: "a Tech League participant profile is not a membership", pattern: /tidak menjadikannya member GDGoC IPB/ },
    // Payment (#461): the captain pays through Ngonlenin, and the site makes no refunds.
    { rule: "who processes the registration fee", pattern: /diproses Ngonlenin/ },
    { rule: "the site makes no refunds", pattern: /Website ini tidak memproses pengembalian dana/ },
    // The payment service fee (#611): the team pays it on top, it is the provider's, and neither fee is refunded.
    { rule: "the team pays the payment service fee on top", pattern: /Biaya pendaftaran belum termasuk biaya layanan pembayaran: kapten membayar keduanya/ },
    { rule: "the service fee is the payment provider's", pattern: /biaya penyedia pembayaran, bukan biaya panitia/ },
    { rule: "neither fee is refunded", pattern: /Biaya pendaftaran dan biaya layanan pembayaran yang sudah dibayar tidak dikembalikan/ },
    // Registration documents (#520): real, the member's own, and what "diterima" needs.
    { rule: "registration documents are real and the member's own", pattern: /Unggah hanya dokumen yang asli dan milik anggota yang bersangkutan/ },
    { rule: "a team is accepted once paid with every document accepted", pattern: /diterima setelah pembayarannya lunas dan semua dokumen anggotanya diterima panitia/ },
    { rule: "members keep their own work", pattern: /tetap milikmu/ },
    { rule: "Apresiasi submissions are published only with consent", pattern: /hanya kalau kamu memberi persetujuan/ },
    // Claude through Hermes and the Anthropic API (#923), with ExosAI as the fallback.
    { rule: "which model Gogo usually uses, and through what", pattern: /biasanya menjawab dengan Claude \(claude-sonnet-5-6\) dari Anthropic, lewat Hermes Agent di server GDGoC IPB dan API Anthropic/ },
    { rule: "who answers when Hermes can't", pattern: /Kalau Hermes tidak bisa menjawab, DeepSeek V4\.1 Flash lewat ExosAI yang menjawab/ },
    { rule: "which providers can temporarily answer instead", pattern: /beralih sementara ke ExosAI saja, ke GPT dari OpenAI, atau ke Gemini lewat layanan gratis Gemini API/ },
    { rule: "messages can reach the provider even without a mention or reply", pattern: /dikirim ke penyedia model meski kamu tidak me-mention atau membalas Gogo/ },
    { rule: "a message can trigger a chime-in or give context for someone else's answer", pattern: /menimbang apakah Gogo perlu ikut menimpali atau sebagai konteks saat menjawab orang lain/ },
    { rule: "what else the provider can receive for an answer", pattern: /penyedia model juga bisa menerima gambar, catatan Memori Gogo milik penanya, ingatan komunitas, dan hasil pencarian di website ini/ },
    { rule: "Gogo's answers can be wrong and are not official", pattern: /bisa keliru atau tidak terbaru, dan bukan keputusan resmi GDGoC IPB/ },
    // Images with GPT Image through Hermes on the Codex plan (gdgoc-bot#254, #905).
    { rule: "Gogo can make images with GPT Image, with the workspace owner's agreement", pattern: /Gogo juga bisa membuat gambar dengan GPT Image dari OpenAI, lewat Hermes dan akun Codex di workspace ChatGPT Business milik orang lain yang sudah menyetujuinya/ },
    { rule: "images are only for members with the Member role, and others get a short refusal (gdgoc-bot#247)", pattern: /Fitur ini hanya untuk anggota GDGoC IPB yang punya peran Member di server Discord, yaitu anggota yang sudah menghubungkan Discord di situs ini; yang lain hanya mendapat jawaban singkat bahwa gambar khusus anggota/ },
    { rule: "the image caps", pattern: /10 gambar per orang dan 40 gambar untuk seluruh server per hari/ },
    { rule: "what goes to OpenAI for an image", pattern: /Prompt yang ditulis Gogo dikirim ke OpenAI, begitu juga gambar yang kamu lampirkan di pesanmu sendiri/ },
    { rule: "which images not to ask for", pattern: /Jangan minta gambar seksual atau vulgar.*wajah atau sosok orang sungguhan yang bisa dikenali, atau logo, sertifikat, dan dokumen resmi palsu/ },
    { rule: "generated images are illustrations, not official information", pattern: /Gambar buatan Gogo, termasuk poster, hanya ilustrasi dan bukan info resmi GDGoC IPB/ },
    // Web search through Hermes on the Codex plan (gdgoc-bot#272, #266).
    { rule: "web search is open to anyone, and the chapter can limit it to members", pattern: /Gogo juga bisa mencari di web untuk siapa pun di server Discord GDGoC IPB, member atau bukan; GDGoC IPB bisa membatasinya hanya untuk anggota yang punya peran Member/ },
    { rule: "the search caps", pattern: /50 pencarian per orang dan 300 pencarian untuk seluruh server per hari WIB/ },
    { rule: "only Gogo's own query goes to OpenAI, on the same Codex seat as images", pattern: /Kata pencarian yang ditulis Gogo dengan kata-katanya sendiri dikirim ke OpenAI lewat Hermes dan akun Codex yang sama, tanpa nama, ID Discord, atau pesan orang lain/ },
    { rule: "the answer and sources reach Claude, which cites them", pattern: /Jawaban singkat dan tautan sumber dari OpenAI lalu dikirim ke Claude, yang menulis balasan Gogo dan menyebutkan sumbernya/ },
  ])("says $rule", ({ pattern }) => {
    render(<TermsPage />);
    expect(document.body.textContent).toMatch(pattern);
  });

  it("no longer names GPT as Gogo's usual model, nor Claude as a temporary switch (#923)", () => {
    render(<TermsPage />);
    const text = document.body.textContent!;
    expect(text).not.toMatch(/biasanya menjawab dengan GPT/);
    expect(text).not.toMatch(/gpt-6\.2-sol/);
    expect(text).not.toMatch(/dikirim ke GPT/);
    expect(text).not.toMatch(/ke Claude dari Anthropic/);
  });

  it("no longer names Gemini on the Google AI Ultra plan as Gogo's usual model, nor Google's terms and age requirement for it (#920)", () => {
    render(<TermsPage />);
    const text = document.body.textContent!;
    expect(text).not.toMatch(/Gemini 4/);
    expect(text).not.toMatch(/Google AI Ultra/);
    expect(text).not.toMatch(/18 tahun/);
  });

  it("no longer says the committee bears the payment service fee (#611)", () => {
    render(<TermsPage />);
    expect(document.body.textContent).not.toMatch(/ditanggung panitia/);
  });

  it("names no payment date, since the terms take effect before payment opens (#502)", () => {
    render(<TermsPage />);
    expect(document.body.textContent).not.toMatch(/10 Desember/);
  });

  it("links Privasi for data, and @gdgoc.ipb for questions", () => {
    render(<TermsPage />);
    const privacy = screen.getAllByRole("link", { name: "Privasi" });
    expect(privacy.length).toBeGreaterThan(0);
    for (const link of privacy) expect(link.getAttribute("href")).toBe("/privasi");
    const gogo = screen.getByRole("heading", { level: 2, name: "Bot Discord Gogo" }).closest("section")!;
    expect(within(gogo).getByRole("link", { name: "Privasi" }).getAttribute("href")).toBe("/privasi");
    const contact = within(screen.getByRole("heading", { level: 2, name: "Kontak" }).closest("section")!).getByRole("link", { name: "@gdgoc.ipb" });
    expect(contact.getAttribute("href")).toBe(communityLinks.instagram);
  });
});
