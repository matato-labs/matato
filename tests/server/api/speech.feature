@liveTranscription
Feature: Correct live transcriptions before delivery

  Scenario: Only a complete correction replaces the original speech
    Given isolated Terra correction is available for live speech
    When the speech provider transcribes "Can you проверить the build?"
    Then the live transcript is "Can you check the build?"
    When the speech provider transcribes "incomplete"
    Then the live transcript is "incomplete"
    When the speech provider transcribes "stall"
    Then the live transcript is "stall"
    When the speech provider transcribes ""
    Then the live transcript is ""
    And the speech provider received exactly 4 requests
