export type DecisionRequest = { question: string; options: Array<string> };

export type DecisionResult = { choice: string };

export type DecisionProviderInfo = {
  id: string;
  label: string;
  keyName: string;
  sharedWith?: string;
};

export type DecisionSettings = {
  provider: string | null;
  providers: Array<DecisionProviderInfo>;
};
