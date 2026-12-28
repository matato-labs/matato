@behavior @dom @interaction
Feature: Conversation dictation

  Scenario: Transcribes raw audio into the latest editable draft without sending a turn
    When I dictate into an edited draft
    Then Matato transcribes raw audio into the latest editable draft without sending a turn

  Scenario: Preserves the draft when the microphone is denied or the gateway needs setup
    When microphone permission or transcription setup fails
    Then Matato preserves the draft when the microphone is denied or the gateway needs setup

  Scenario: Cancels the upload when the conversation changes and ignores its late transcript
    When I change conversations during transcription
    Then Matato cancels the upload when the conversation changes and ignores its late transcript

  Scenario: Releases a microphone granted after cancellation without uploading audio
    When microphone permission arrives after cancellation
    Then Matato releases a microphone granted after cancellation without uploading audio

  Scenario: Stops at two minutes and refuses to upload a recording over 10 MiB
    When dictation exceeds its time and size budgets
    Then Matato stops at two minutes and refuses to upload a recording over 10 MiB

  Scenario: Releases a microphone granted after audio suspends during setup
    When audio suspends during microphone setup
    Then Matato releases a microphone granted after audio suspends during setup
