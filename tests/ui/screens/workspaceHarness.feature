@dom @workspaceHarnessUi
Feature: Workspace harness selection in Settings

  Scenario: Switching harness loads the new default model's thinking levels
    Given Pi settings with medium thinking and a Codex default supporting only high thinking
    When I switch the workspace harness to Codex in Settings
    Then Settings offers only high thinking and no Pi model
    And saving workspace defaults stores Codex with high thinking
