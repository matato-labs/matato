Feature: Codex app-server notifications in a session
  Background:
    Given a Codex turn event translator

  Scenario: Stream text and count cached input only once
    When Codex reports a retryable error
    And Codex streams an answer in two parts
    Then the session receives both answer deltas in order
    When Codex reports the completed answer and its usage
    And Codex ends the turn with status completed
    Then the final assistant message contains one answer with token usage
    And the Codex turn settles once with stop reason stop

  Scenario: Record a command and its output before the final answer
    When Codex runs a failing command with streamed output
    Then the session receives the command, partial output and failed tool result
    When Codex reports the completed answer and its usage
    And Codex ends the turn with status completed
    Then the final assistant message contains one answer with token usage
    And the Codex turn settles once with stop reason stop

  Scenario Outline: Preserve the terminal outcome even without assistant text
    When Codex ends the turn with status <status>
    Then the Codex turn settles once with stop reason <reason>
    And the final Codex assistant error is "<message>"

    Examples:
      | status      | reason  | message            |
      | interrupted | aborted | aborted            |
      | failed      | error   | Model unavailable  |

  Scenario: Terminal error notifications and transport failures cannot settle twice
    When Codex reports a terminal error followed by a disconnect
    And Codex ends the turn with status failed
    Then the Codex turn settles once with stop reason error
    And the final Codex assistant error is "Quota exceeded"
