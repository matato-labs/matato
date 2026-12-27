@harnessWorkspace
Feature: Workspace harness routing
  Scenario: Only the bot catalog uses the configured Codex default
    Given a workspace with Pi and Codex workers
    When I start a conversation with the Codex workspace default
    Then Codex runs with full access and no approvals
    And the bot catalog defaults to "test" and the Codex preview defaults to "native"

  Scenario: Preview, switch and reopen a conversation without mixing workers
    Given a workspace with Pi and Codex workers
    Then previewing Codex models leaves Pi active
    And Pi trusts the workspace for the catalog worker
    When I start a conversation with the Codex workspace default
    And I change the workspace default to Pi during that conversation
    Then the live worker still completes a Codex turn
    And the stopped conversation retains the Codex reply
    And reopening with Codex restores the exchange to the new thread

  Scenario: Model lookup uses the new harness when reopening a stopped conversation
    Given a workspace with Pi and Codex workers
    When I start a conversation with the Codex workspace default
    And I change the workspace default to Pi during that conversation
    Then the live worker still completes a Codex turn
    And the stopped conversation retains the Codex reply
    And requesting models reopens the conversation with only Pi models
    And Pi trusts the workspace for the session worker

  Scenario: Reopening restores full text from the active branch while keeping display limits
    Given a workspace with Pi and Codex workers
    When I start a conversation with the Codex workspace default
    And I reopen a transcript with long messages and a discarded reply
    Then Codex receives only the complete text from the active branch
    And the reopened session still caps the displayed messages

  Scenario: Native voice keeps spoken turns on the call thread
    Given a workspace with Pi and Codex workers
    When I start a conversation with the Codex workspace default
    And I connect a native voice call through Codex
    Then the call contains both spoken messages without a second prompt
    And that call refuses a second connection and API voice prompts
