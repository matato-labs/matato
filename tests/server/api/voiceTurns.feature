@backend
Feature: Keep live calls separate from written sessions

  Background:
    Given a written travel conversation

  Scenario: Hanging up twice posts one durable summary without a written turn
    Given a call with Decisions enabled and a different model for writing
    When I ask which train to take by voice
    Then only the written conversation is listed and it has no messages
    When I hang up twice
    Then the call refuses speech and only its worker produces the summary
    And the stopped call cannot be opened or aborted
    When I restart and ask when to book in writing
    Then the written model receives the summary without the spoken exchange
    And the next written prompt omits the summary
    And resetting the travel agent clears the written conversation

  Scenario: An empty call leaves no history
    Given an empty travel call
    When I hang up the travel call
    Then no worker starts and no summary appears
    And resetting the travel agent clears the written conversation
    And there are no archived sessions

  Scenario: Hanging up cancels a pending booking instead of approving it
    Given an empty travel call
    And the bot requires approval to book a ticket
    When the call rejects a typed prompt and accepts a spoken booking request
    And I hang up the travel call
    Then the booking turn is cancelled
    And restarting reports unfinished actions without replaying the booking
    And resetting the travel agent clears the written conversation

  Scenario: Voice retries cannot bypass a booking approval
    Given an empty travel call
    And I have asked in writing to book the trip
    When I say Berlin and the booking tool asks for confirmation
    Then only an identical retry can retrieve the waiting turn
    And reconnecting still shows the pending approval
    When I confirm the booking
    Then the bot completes the original spoken turn
    When I ask for the departure time by voice and a summary in writing
    Then only the first spoken prompt includes the written history
    And the written messages and voice receipt survive a restart
