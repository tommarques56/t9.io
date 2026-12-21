let signedIn = false;

export function setHostedModelsSignedIn(value: boolean): void {
  signedIn = value;
}

export function hostedModelsSignedIn(): boolean {
  return signedIn;
}
