@voiceDraft
Feature: Deciding when to send a live voice draft
  Scenario: A second of silence gives Decisions one more chance to send the full thought
    Given live voice with Decisions on
    And Decisions will answer "wait, send"
    When the speaker says "Check"
    And the speaker says "the deployment."
    Then the pause threshold is 650 ms
    And Decisions was not contacted
    When the speaker pauses at 100 ms
    And silence continues for 999 ms
    Then Decisions has checked "Check the deployment." 1 time
    And the draft is waiting without sending or discarding speech
    When silence continues for 1 ms
    Then Decisions has checked "Check the deployment." 2 times
    And the second check reports another second of silence
    And the only message is "Check the deployment." from 100 ms

  Scenario: Ending a call cancels the silence check
    Given live voice with Decisions on
    And Decisions will answer "wait"
    When the speaker says "Check the build"
    And the speaker pauses at 100 ms
    And the call ends
    And silence continues for 5000 ms
    Then Decisions has checked "Check the build" 1 time
    And no message or discard notice was emitted

  Scenario: A second wait does not cause polling or force a send
    Given live voice with Decisions on
    And Decisions will answer "wait, wait"
    When the speaker says "Show me the"
    And the speaker pauses at 100 ms
    And silence continues for 10000 ms
    Then Decisions has checked "Show me the" 2 times
    And the draft is waiting without sending or discarding speech

  Scenario: More speech cancels the silence check and extends the draft
    Given live voice with Decisions on
    And Decisions will answer "wait, send"
    When the speaker says "Can you check"
    And the speaker says "the"
    And the speaker pauses at 100 ms
    And silence continues for 999 ms
    Then Decisions has checked "Can you check the" 1 time
    And the draft is waiting without sending or discarding speech
    When the speaker resumes
    And the speaker says "deployment from yesterday?"
    And 1000 ms pass before the next pause
    Then Decisions has checked "Can you check the" 1 time
    When the speaker pauses at 6000 ms
    And the speaker pauses at 6100 ms
    And silence continues for 5000 ms
    Then the last check includes "Can you check the deployment from yesterday?"
    And the only message is "Can you check the deployment from yesterday?" from 6000 ms

  Scenario: An empty transcript cannot complete an unfinished thought
    Given live voice with Decisions on
    And Decisions will answer "wait"
    When the speaker says "Can you check the"
    And the speaker pauses at 100 ms
    And the speaker says ""
    And the speaker pauses at 200 ms
    And silence continues for 5000 ms
    Then Decisions has checked "Can you check the" 1 time
    And the live draft contains "Can you check the"
    And the draft is waiting without sending or discarding speech

  Scenario: Unrelated speech is absent from the next message
    Given live voice with Decisions on
    And Decisions will answer "ignore, send"
    When the speaker says "Pass the salt, Anna."
    And the speaker pauses at 100 ms
    And silence continues for 5000 ms
    Then the draft was discarded once without sending
    When the speaker says "What time is it?"
    And the speaker pauses at 6000 ms
    Then the only message is "What time is it?" from 6000 ms

  Scenario: Silence alone does not need a decision
    Given live voice with Decisions on
    When the speaker says "  "
    And the speaker pauses at 100 ms
    Then Decisions was not contacted
    And the draft was discarded once without sending

  Scenario: A late decision cannot send a stale draft
    Given live voice with Decisions on
    And Decisions will answer "pending, send"
    When the speaker says "Find a train."
    And the speaker pauses at 100 ms
    And the speaker resumes
    Then the pending decision was cancelled
    When the speaker says "To Paris."
    And the speaker pauses at 200 ms
    Then the only message is "Find a train. To Paris." from 200 ms
    When the late decision returns "send"
    And silence continues for 5000 ms
    Then the only message is "Find a train. To Paris." from 200 ms

  Scenario: Cancelling the draft suppresses a late provider failure
    Given live voice with Decisions on
    And Decisions will answer "pending"
    When the speaker says "Do not send."
    And the speaker pauses at 100 ms
    And the call ends
    Then the pending decision was cancelled
    When the late decision returns "failure"
    And silence continues for 5000 ms
    Then no message or discard notice was emitted

  Scenario: Failed classification never sends unchecked speech
    Given live voice with Decisions on
    And Decisions will answer "failure"
    When the speaker says "Book it."
    And the speaker pauses at 100 ms
    Then the draft was discarded once without sending
    And the speaker is told nothing was sent

  Scenario: A late send cannot override the decision deadline
    Given live voice with Decisions on
    And Decisions will answer "pending"
    When the speaker says "Go ahead."
    And the speaker pauses at 100 ms
    And silence continues for 2999 ms
    Then no message or discard notice was emitted
    When silence continues for 1 ms
    Then the pending decision was cancelled
    And the draft was discarded once without sending
    When the late decision returns "send"
    Then the draft was discarded once without sending

  Scenario Outline: Disabling Decisions preserves phrase-based pauses
    Given live voice with Decisions off
    When the speaker says "<phrase>"
    Then the pause threshold is <pause> ms
    And no message or discard notice was emitted
    When the speaker pauses at 100 ms
    Then Decisions was not contacted
    And the only message is "<phrase>" from 100 ms

    Examples:
      | phrase                | pause |
      | Where?                | 650   |
      | Read it.              | 650   |
      | Find Paris            | 650   |
      | Show me               | 1800  |
      | Wait…                 | 1800  |
      | I was thinking about. | 1800  |
