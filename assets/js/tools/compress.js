// 용량 줄이기
App.register("compress", () => {
  const sum = (list) => list.reduce((a, b) => a + b, 0);

  FileTool.create(document.querySelector("[data-compress]"), {
    id: "cp",
    action: "용량 줄이기",
    zipName: "용량 줄인 파일",
    formats: "JPG, PNG, WebP, HEIC, BMP, AVIF, PDF",
    controls: `
      <div class="field">
        <label for="cp-level">줄이는 정도</label>
        <select id="cp-level">
          <option value="low">조금 (화질 우선)</option>
          <option value="mid" selected>보통</option>
          <option value="high">많이 (용량 우선)</option>
        </select>
      </div>`,
    accepts: (kind) => kind !== "gif",   // 움직이는 GIF 가 멈춰 버린다

    async run(item, { used, step, stopped }) {
      const level = document.getElementById("cp-level").value, base = Files.baseName(item.file.name), before = item.file.size;
      const small = item.kind === "pdf"
        ? await Shrink.pdf(item.file, level, { step, stopped })
        : await Shrink.image(item.file, item.kind, level);
      if (!small) {
        item.result = `${Files.size(before)}, 더 줄일 수 없어 그대로예요`;
        const ext = item.file.name.match(/\.([^.]+)$/)?.[1] || item.kind;
        return [{ name: Files.unique(used, base, ext), blob: item.file }];
      }
      const changed = small.ext !== item.kind ? `, ${small.ext.toUpperCase()}로 바뀜` : "";
      item.result = `${Files.size(before)} → ${Files.size(small.blob.size)} (${Math.round((1 - small.blob.size / before) * 100)}% 줄어듦${changed})`;
      return [{ name: Files.unique(used, `${base}_작게`, small.ext), blob: small.blob }];
    },

    summary(items) {
      const before = sum(items.map((i) => i.file.size)), after = sum(items.flatMap((i) => i.outputs.map((o) => o.blob.size)));
      if (after >= before) return "이미 충분히 작아요.";
      return items.length > 1 ? `모두 ${Files.size(before)}에서 ${Files.size(after)}로 줄었어요.` : "다 줄였어요.";
    },
  });
});
