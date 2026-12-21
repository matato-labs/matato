@workspaceHarness @modelOverrides
Feature: Bot model selection for the workspace harness

  Scenario Outline: Only compatible overrides take precedence
    Given the "<harness>" harness uses "<default>"
    When a bot requests model "<override>" with high thinking
    Then its effective model is "<effective>" with high thinking

    Examples:
      | harness | default      | override   | effective    |
      | pi      | mock/default | mock/bot   | mock/bot     |
      | pi      | mock/default | codex/bot  | mock/default |
      | codex   | codex/main   | mock/bot   | codex/main   |
      | codex   | codex/main   | codex/bot  | codex/bot    |
