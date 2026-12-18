@realtimeInput
Feature: Streaming live speech to Pi
  Background:
    Given a WebRTC call with manual turn detection

  Scenario: Deltas are visible before commit but only the final text is submitted
    When speech starts on the live track
    And the partial transcript of "a" is "Cancel"
    Then the caller sees "Cancel" without a submission
    When the speaker stops for item "a"
    And the partial transcript of "a" is " the booking"
    Then the caller sees "Cancel the booking" without a submission
    When the final transcript of "a" is "Do not cancel the booking."
    Then Pi receives only "Do not cancel the booking."

  Scenario: A speaker resumes before the prior final transcript arrives
    When speech starts on the live track
    And the speaker stops for item "a"
    And speech starts on the live track
    And the speaker stops for item "b"
    And the final transcript of "b" is "Thursday."
    Then no live message is submitted
    When the final transcript of "a" is "Move it to"
    Then Pi receives only "Move it to Thursday."

  Scenario: A pause for permission discards the pending transcript
    When speech starts on the live track
    And the speaker stops for item "a"
    And the live track pauses for approval
    And speech starts on the live track
    And the partial transcript of "a" is "Yes"
    And the partial transcript of "b" is "What"
    Then the caller sees "What" without a submission
    When the final transcript of "a" is "Yes"
    And the speaker stops for item "b"
    And the final transcript of "b" is "What happened?"
    Then Pi receives only "What happened?"

  Scenario: An incomplete stream fails closed
    When speech starts on the live track
    And the partial transcript of "a" is "Delete"
    And the speaker stops for item "a"
    And the provider never sends the final text
    Then the call reports a transcription failure without sending the partial text
