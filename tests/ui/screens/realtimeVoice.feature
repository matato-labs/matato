@dom
Feature: Live calls over WebRTC
  Background:
    Given a live WebRTC call on this device

  Scenario: Muting cancels a provisional transcript
    When the caller starts speaking over WebRTC
    And the caller mutes before transcription finishes
    Then the live peer closes and late text cannot reach Pi

  Scenario: Read only Pi's reply and stop it locally
    When the caller starts speaking over WebRTC
    And the WebRTC transcript finishes with a correction
    Then Pi gets only the correction and the voice model reads Pi's reply out of context
    When the caller stops WebRTC playback
    Then the speaker is silent without closing the live microphone

  Scenario: Connection loss is visible without switching to uploads
    When the WebRTC connection fails
    Then the microphone stops without a recording upload
    And the call error appears once in the chat pop-up
