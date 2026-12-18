@dom
Feature: Live voice in a conversation

  Scenario: Call summaries do not replace the written reply
    Given a written train reply followed by two call summaries
    When I open the written train conversation
    Then the reply and both summaries appear as separate messages

  Scenario: Recheck an unpunctuated draft after a pause
    Given a live voice call transcribes "Find Berlin"
    When I speak and pause for 900 milliseconds
    Then the draft appears without asking Decisions
    When I stay silent for another 150 milliseconds
    Then Decisions waits once and sends the unchanged draft on the second check

  Scenario Outline: Check an unconfirmed send after hiding the tab
    Given a live voice call transcribes "Spoken once."
    When I hide and reopen the tab during the send
    Then the microphone stops and the send is interrupted
    When restarting voice returns receipt status <status>
    Then the call resumes without repeating the message

    Examples:
      | status |
      | 200    |
      | 404    |
      | 500    |
