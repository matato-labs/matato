@backend @workspaceHarness
Feature: Workspace harness settings

  Scenario: Switching harness clears only an omitted model
    Then the workspace uses "pi" without a model
    When I save workspace harness "pi" with model "mock/default"
    And I save workspace harness "pi"
    Then the workspace uses "pi" with model "mock/default"
    When I save workspace harness "codex"
    Then the workspace uses "codex" without a model
    When I save workspace harness "codex" with model "codex/gpt"
    And I restart the workspace backend
    Then the workspace uses "codex" with model "codex/gpt"
    When I save workspace harness "pi" with model "mock/new"
    Then the workspace uses "pi" with model "mock/new"

  Scenario: Rejected settings do not replace the saved harness or model
    Given I save workspace harness "codex" with model "codex/gpt"
    Then workspace harness "other" with model "mock/default" is rejected
    And workspace harness "pi" with model "codex/gpt" is rejected
    And workspace harness "codex" with model "mock/default" is rejected
    And workspace harness "codex" with model "codex/" is rejected
    And the workspace uses "codex" with model "codex/gpt"

  Scenario: Model previews cannot select an invalid harness or override a session
    Then the model preview query "harness=other" is rejected
    And the model preview query "session_id=example&harness=pi" is rejected

  Scenario: Codex is unavailable during model discovery
    Given the workspace backend has no Codex executable on its path
    Then the Codex model preview fails without exposing process details
    And the workspace uses "pi" without a model
