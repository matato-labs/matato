@behavior
Feature: Session rotation

  @backend
  Scenario: Context rotation preserves the old transcript and executes queued turns once across restart
    When I rotate context during a queued turn
    Then context rotation preserves the old transcript and executes queued turns once across restart

  @backend
  Scenario: Reset replaces an unreadable standing transcript without losing it
    When I reset an unreadable transcript
    Then reset replaces an unreadable standing transcript without losing it

  @backend
  Scenario: Reset cancels a queued prompt when replacement Pi discovery fails
    When Pi discovery fails during a queued reset
    Then reset cancels a queued prompt when replacement Pi discovery fails

  @backend
  Scenario: Reset clears unread answers and a retry does not archive an empty conversation
    When I retry resetting a conversation with unread answers
    Then reset clears unread answers and a retry does not archive an empty conversation

  @channel
  Scenario: Reset cancels shared turns and preserves the channel binding
    When I reset a channel with queued work
    Then reset cancels shared turns and preserves the channel binding
