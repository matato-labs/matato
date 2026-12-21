@harnessWorkspace
Feature: Workspace harness routing
  Scenario: Preview, switch and reopen a conversation without mixing workers
    Given a workspace with Pi and Codex workers
    Then previewing Codex models leaves Pi active
    When I start a conversation with the Codex workspace default
    And I change the workspace default to Pi during that conversation
    Then the live worker still completes a Codex turn
    And the stopped conversation retains the Codex reply
    And reopening with Codex restores the exchange to the new thread
