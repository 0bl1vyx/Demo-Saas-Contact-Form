const formView = document.getElementById("formView");
const successView = document.getElementById("successView");
const form = document.getElementById("demoForm");
const submitBtn = document.getElementById("submitBtn");
const btnLabel = submitBtn.querySelector(".btn-label");
const formError = document.getElementById("formError");
const successHeading = document.getElementById("successHeading");
const successMessage = document.getElementById("successMessage");
const resetBtn = document.getElementById("resetBtn");

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function setLoading(isLoading) {
  submitBtn.disabled = isLoading;
  submitBtn.classList.toggle("is-loading", isLoading);
  btnLabel.textContent = isLoading ? "Submitting..." : "Book a Demo";
}

function clearErrors() {
  formError.innerHTML = "";
  formError.classList.add("hidden");
}

function showErrors(messages) {
  const items = messages.filter(Boolean);
  if (items.length === 0) {
    formError.textContent = "Please check your details and try again.";
  } else if (items.length === 1) {
    formError.textContent = items[0];
  } else {
    formError.innerHTML = `<ul>${items.map((msg) => `<li>${escapeHtml(msg)}</li>`).join("")}</ul>`;
  }
  formError.classList.remove("hidden");
}

function showConfirmation({ fullName, companyName, workEmail }) {
  const firstName = fullName.trim().split(/\s+/)[0] || "there";
  successHeading.textContent = `Thanks, ${firstName} — we've got your request.`;
  successMessage.textContent = `Our team is reviewing your details for ${companyName.trim()} and will reach out to ${workEmail.trim()} shortly.`;

  formView.classList.add("hidden");
  successView.classList.remove("hidden");
}

resetBtn.addEventListener("click", () => {
  form.reset();
  clearErrors();
  successView.classList.add("hidden");
  formView.classList.remove("hidden");
});

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  clearErrors();
  setLoading(true);

  const payload = {
    fullName: form.fullName.value,
    workEmail: form.workEmail.value,
    companyName: form.companyName.value,
    companyDomain: form.companyDomain.value,
    teamSize: form.teamSize.value,
    useCase: form.useCase.value,
  };

  try {
    const response = await fetch("/api/demo-request", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });

    const data = await response.json().catch(() => ({}));

    if (response.ok && data.ok) {
      showConfirmation(payload);
      return;
    }

    if (response.status === 400 && Array.isArray(data.details) && data.details.length > 0) {
      showErrors(data.details);
    } else {
      showErrors(["We couldn't submit your request right now. Please try again in a moment."]);
    }
  } catch {
    showErrors(["Unable to connect right now. Please check your connection and try again."]);
  } finally {
    setLoading(false);
  }
});
