// QR코드 만들기
App.register("qr", () => {
  const input = document.getElementById("qr-input"), note = document.getElementById("qr-note");
  const panel = QrPanel.create(document.querySelector("[data-qr-panel]"), "주소를 넣으면 여기에 QR코드가 나타나요");

  input.addEventListener("input", () => {
    const address = Address.read(input.value);
    let error = address?.error || "";
    const state = panel.set(address && !error ? { ...address, fileName: address.host } : null);
    if (state === "too-long") error = "내용이 너무 길어서 QR코드에 담을 수 없어요. 더 짧은 주소를 넣어 주세요.";

    const notes = [];
    if (address && !error) {
      if (address.addedHttps) notes.push("앞에 https://를 붙여서 만들었어요.");
      if (!address.isUrl) notes.push("웹 주소가 아니라서 글자 그대로 담았어요. 찍으면 글자가 보여요.");
      if (state === "dense") notes.push("내용이 길어서 QR코드가 촘촘해요. 멀리서는 잘 안 찍힐 수 있어요.");
    }
    note.textContent = error || notes.join(" ");
    note.classList.toggle("is-error", Boolean(error));
    input.setAttribute("aria-invalid", String(Boolean(error)));
  });
});
