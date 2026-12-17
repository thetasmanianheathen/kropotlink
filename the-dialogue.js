// Even the gods have to ask five times.

const wanderer = document.getElementById("portrait");
const huginn = document.getElementById("huginn");
const muninn = document.getElementById("muninn");
const thought = document.getElementById("thought");
const memory = document.getElementById("memory");
const strikes = document.getElementById("strikes");
const diamonds = strikes.querySelectorAll("span");

const dialogue = document.getElementById("dialogue");
const verse = dialogue.content.querySelector("#verse").cloneNode(true);
const lines = verse.querySelectorAll("p");

const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

// Thought asks. Memory answers.

const turns = [
    { speaker: thought, duration: 2500 },
    { speaker: memory,  duration: 3500 },
    { speaker: thought, duration: 2500 },
    { speaker: memory,  duration: 2600 }
];

let count = 0;
let nextLine = null;

function showAll() {
    clearTimeout(nextLine);
    nextLine = null;
    thought.classList.remove("speaks");
    memory.classList.remove("speaks");
    lines.forEach(line => line.classList.remove("pending"));
}

function speak(index) {
    const { speaker, duration } = turns[index];

    lines[index].classList.remove("pending");
    speaker.classList.add("speaks");

    nextLine = setTimeout(() => {
        speaker.classList.remove("speaks");

        if (index + 1 < lines.length) {
            speak(index + 1);
        } else {
            nextLine = null;
        }
    }, duration);
}

function tellStory() {
    if (reducedMotion.matches) {
        showAll();
        return;
    }

    lines.forEach(line => line.classList.add("pending"));
    speak(0);
}

function linkVideo(raven, id, title) {
    raven.href = "https://www.youtube.com/watch?v=" + id;
    raven.target = "_blank";
    raven.rel = "noopener noreferrer";
    raven.title = title + " — Jackson Crawford";
    raven.setAttribute("aria-label", raven.title + " on YouTube");
}

function awakenRavens() {
    huginn.src = "artwork/seasonal/huginn.png";
    muninn.src = "artwork/seasonal/muninn.png";

    huginn.alt = "Huginn turns towards Muninn";
    muninn.alt = "Muninn turns towards Huginn";

    linkVideo(thought, "7NrQpEn61n0", "Huginn — The Names of Odin's Ravens");
    linkVideo(memory, "ULZfQfQAQ8Q", "Muninn — Solstice and Jól / Yule");

    verse.setAttribute("aria-live", "polite");

    setTimeout(() => {
        strikes.replaceWith(verse);
        tellStory();
    }, 400);
}

wanderer.addEventListener("click", () => {
    if (verse.isConnected) {
        if (nextLine !== null) {
            showAll();
        } else {
            tellStory();
        }
        return;
    }

    if (count >= diamonds.length) return;

    diamonds[count].classList.add("lit");
    count++;

    if (count === diamonds.length) {
        awakenRavens();
    }
});

reducedMotion.addEventListener("change", () => {
    if (verse.isConnected && reducedMotion.matches) {
        showAll();
    }
});