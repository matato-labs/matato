@dom
Feature: Deliver WebRTC speech without disrupting Pi turns
  Background:
    Given a WebRTC call with a pending Pi reply

  Scenario: Short breaths and long utterances stay together
    When the caller speaks for 31 seconds with a brief breath and then pauses
    And the caller continues while the previous transcription finishes
    Then the call submits one joined turn and no recordings

  Scenario: The call uses a single status for each stage of the reply
    When the caller asks Pi for directions
    Then the call status is only "Thinking"
    When Pi runs a tool during the call
    Then the call status is only "Working"

  Scenario: A quick answer is read in one piece
    When the caller asks Pi for directions
    And Pi previews "Of course. Take"
    And Pi finishes with "Of course. Take the train to Berlin."
    Then the only reading is "Of course. Take the train to Berlin."

  Scenario: Read complete sentences and only the unspoken remainder
    When the caller asks Pi for directions
    And Pi streams thinking, a different turn, markup and an unfinished sentence
    Then no reading has started
    When Pi previews "Visit Berlin. Take"
    Then the only reading is "Visit Berlin."
    When the first reading finishes after its audio drains
    And Pi finishes with "Visit Berlin. Then [walk](https://private.example)."
    Then the only additional reading is "Then walk."

  Scenario Outline: Withdraw unsafe preview audio and keep the receipt wait
    When the caller asks Pi for directions
    And Pi previews "Tomorrow. At noon. Take"
    Then the only reading is "Tomorrow. At noon."
    When the preview is withdrawn for <reason>
    Then the speaker stops without aborting the receipt wait
    When Pi finishes with "Tomorrow at three."
    Then the only additional reading is "Tomorrow at three."

    Examples:
      | reason           |
      | revised text     |
      | missing turn ID  |
      | approval         |

  Scenario: Interrupt the audio without answering an approval
    When the caller asks Pi for directions
    And Pi finishes with "Take the train."
    Then the only reading is "Take the train."
    When the microphone picks up short noise and then sustained speech
    Then the audio stops and a second message is submitted
    When the second turn queues and an approval appears
    Then speech cannot answer the approval and mute releases the track

  Scenario: A short correction while Pi thinks does not cancel the bot
    When the caller asks Pi for directions
    And the caller corrects the request before Pi starts speaking
    Then only the receipt wait is aborted and Pi receives the correction

  Scenario: Audio suspension closes the peer and releases the microphone
    When the caller asks Pi for directions
    And Pi finishes with "Take the train."
    Then the only reading is "Take the train."
    When the audio context is suspended during WebRTC playback
    Then resuming reconnects without replaying the old reply

  Scenario: Recover a lost acknowledgement once without replaying it
    When the session disconnects before the voice message is acknowledged
    And the call reconnects and finds the original receipt
    Then a late acknowledgement does not replay audio or send the message again
