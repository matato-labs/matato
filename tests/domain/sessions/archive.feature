@sessionArchive
Feature: Archive a bot during an active dialog
  Scenario: Finish only the work already admitted to the bot
    Given a travel planner is waiting for confirmation with a follow-up queued
    When the travel planner is archived
    Then the active dialog, queued follow-up and transcript are unchanged
    And the archived planner rejects new prompts, steering and model changes
    When the user confirms the archived planner's existing dialog
    Then the admitted answer completes but the queued follow-up fails before dispatch
    And only the admitted dialog appears in the transcript
    When the archived planner's session stops
    Then its worker exits and the session cannot reopen or change the transcript
