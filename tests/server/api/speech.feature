@oneTimeSpeech
Feature: Dictate a draft and listen to a reply without a call
  Background:
    Given a speech gateway with a local Realtime speaker

  Scenario: Dictate skips rewriting by default
    When I dictate a single WebM recording
    Then Dictate returns the original transcript without invoking the harness

  @dictationRewrite
  Scenario: Dictate preserves the original recording for file transcription
    Given the host has an OpenAI API key
    When I dictate a single WebM recording
    Then the file transcription model receives the recording and returns editable text
    And Pi proofreads only the transcript with Luna thinking off
    And the speaker does not connect

  @dictationRewrite
  Scenario: Dictate uses the selected Codex harness
    Given Codex is selected for dictation
    And the host has an OpenAI API key
    When I dictate a single WebM recording
    Then the file transcription model receives the recording and returns editable text
    And Codex proofreads only the transcript with Luna thinking off

  @dictationRewrite
  Scenario Outline: Codex keeps the draft when Luna returns <result>
    Given Codex is selected for dictation
    And Luna returns "<result>"
    When I dictate a single WebM recording
    Then the original transcript remains editable
    And Codex proofreads only the transcript with Luna thinking off

    Examples:
      | result            |
      | incomplete        |
      | duplicate answers |
      | tool call         |
      | refusal           |
      | extra fields      |
      | empty             |

  @dictationRewrite
  Scenario: Dictate preserves the draft when the workspace harness cannot be read
    Given the workspace harness lookup fails during proofreading
    When I dictate a single WebM recording
    Then the original transcript remains editable

  @dictationRewrite
  Scenario Outline: Dictate keeps the original text if proofreading fails
    Given Luna returns "<result>"
    When I dictate a single WebM recording
    Then the original transcript remains editable
    And Pi proofreads only the transcript with Luna thinking off

    Examples:
      | result         |
      | incomplete     |
      | wrong provider |
      | wrong model    |
      | extra fields   |
      | tool call      |
      | array text     |
      | refusal        |
      | empty          |
      | error          |
      | timeout        |

  @dictationRewrite
  Scenario: Silence needs no proofreading
    When I dictate a silent recording
    Then no transcript is sent for proofreading

  Scenario: Listen reads just the requested text as one WAV file
    When I listen to a reply after replacing the saved token
    Then the speaker reads only that reply with the new token and no conversation history
    And the browser receives only the completed mono WAV file

  Scenario Outline: An unusable response never produces a partial clip
    Given the speaker will send <failure>
    When I listen to a reply after replacing the saved token
    Then playback fails safely and closes the socket

    Examples:
      | failure                  |
      | invalid audio            |
      | a partial sample         |
      | too much audio           |
      | no audio                 |
      | an incomplete response   |
      | a missing audio boundary |
      | a provider error         |
      | a disconnect             |

  Scenario: Stopping playback releases a stalled speaker
    Given the speaker will send no reply
    When I stop listening before the first audio sample
    Then the speaker disconnects without retrying

  Scenario Outline: Live calls no longer accept recording or playback uploads
    When I post to the retired speech route "<path>"
    Then the retired speech route rejects the request before reading a token

    Examples:
      | path                |
      | live-transcriptions |
      | live-playback       |
