import * as SecureStore from "expo-secure-store";

export type AnswerSurface = "iphone" | "computer";

const ANSWER_SURFACE_KEY = "t9io.answer-surface";
const IPHONE_ENVIRONMENT_KEY = "t9io.created-iphone-environment";

let answerSurface: AnswerSurface = "iphone";
let iphoneEnvironmentCreated = false;
const listeners = new Set<() => void>();

function emit(): void {
  for (const listener of listeners) listener();
}

export function getAnswerSurface(): AnswerSurface {
  return answerSurface;
}

export function setAnswerSurface(next: AnswerSurface): void {
  if (answerSurface === next) return;
  answerSurface = next;
  emit();
  void SecureStore.setItemAsync(ANSWER_SURFACE_KEY, next).catch(() => {});
}

export function getIphoneEnvironmentCreated(): boolean {
  return iphoneEnvironmentCreated;
}

export function setIphoneEnvironmentCreated(created: boolean): void {
  if (iphoneEnvironmentCreated === created) return;
  iphoneEnvironmentCreated = created;
  emit();
  void SecureStore.setItemAsync(IPHONE_ENVIRONMENT_KEY, created ? "1" : "0").catch(() => {});
}

export function subscribeAnswerSurface(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

void Promise.all([
  SecureStore.getItemAsync(ANSWER_SURFACE_KEY),
  SecureStore.getItemAsync(IPHONE_ENVIRONMENT_KEY),
])
  .then(([storedSurface, storedCreated]) => {
    if (storedSurface === "iphone" || storedSurface === "computer") {
      answerSurface = storedSurface;
    }
    iphoneEnvironmentCreated = storedCreated === "1";
    emit();
  })
  .catch(() => {});
